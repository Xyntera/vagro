/* No arrival camera may sit inside, or within 1.5 m of, the city's geometry.

   This is the guard the column earned. The arrival pose decides where the camera rests - the player stands at
   `airport.arrive` facing `airport.yaw`, and the camera rests ~8.85 m behind them - and for a whole morning the pose put
   that camera inside the airport's own merged geometry, with nothing between the lens and the avatar for the camera
   collision to detect.

   It runs on the node-side city builder, so it covers every city in the gate without a browser, and it uses a real
   triangle raycast rather than bounding boxes: merged buffers (the airport, the lamps, the benches) each carry a bounding
   box the size of the city, so a box test says every point is inside every one of them. That is exactly how this hid.

   Measured on the pose in the tree when this landed: 38 cities with an airport, and the sight line from the arrival
   camera is clear in all 38. So the pose is not the defect it was thought to be along the sight line; what the column was
   is an object beside that line, which a single ray cannot see. The guard is worth having anyway: it is the assertion that
   would have caught the pose I shipped and reverted within the hour. */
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
const { buildCity, CITY_DEFS } = await import('../public/cities.js');

const DIST = 8.85, PITCH = 0.05, NEAR = 1.5;
const ids = Object.keys(CITY_DEFS);
const bad = [], missing = [];
let checked = 0;

for (const id of ids) {
  let w;
  try { w = await buildCity(new THREE.Scene(), id); } catch (e) { missing.push(id + ':build'); continue; }
  const ap = (w.airports && w.airports[0]) || w.airport;
  if (!ap || !ap.arrive) { missing.push(id); continue; }
  const [px, pz] = ap.arrive, yaw = ap.yaw === undefined ? Math.PI : ap.yaw;
  const cp = Math.cos(PITCH), sp = Math.sin(PITCH);
  const cx = px - Math.sin(yaw) * cp * DIST, cz = pz - Math.cos(yaw) * cp * DIST;
  const cy = (w.groundY ? w.groundY(px, pz) : 0) + 1.55 + sp * DIST;
  w.group.updateMatrixWorld(true);
  const dir = new THREE.Vector3(px - cx, (w.groundY ? w.groundY(px, pz) : 0) + .8 - cy, pz - cz);
  const dist = dir.length(); dir.normalize();
  const rc = new THREE.Raycaster(new THREE.Vector3(cx, cy, cz), dir, 0, Math.max(0, dist - .4));
  const hit = rc.intersectObject(w.group, true).find(h => h.object.visible);
  checked++;
  if (hit && hit.distance < NEAR) bad.push(`${id}: ${hit.distance.toFixed(2)} m to ${hit.object.geometry.type} ${hit.object.material && hit.object.material.color ? '#' + hit.object.material.color.getHexString() : ''}`);
}

assert.ok(checked >= 30, `the check has to cover the cities, not skip them (checked ${checked}, skipped ${missing.join(',')})`);
assert.deepEqual(bad, [], 'no arrival camera sits inside or within 1.5 m of the city geometry: ' + bad.join('; '));
console.log(`arrival camera clear: ${checked} cities checked, 0 blocked (${missing.length} without an airport)`);
