/* No arrival camera may sit inside, or within 1.5 m of, the city's geometry.

   This is the guard the column earned. Every arrival puts the player at a descriptor's `arrive` point facing a yaw, and the
   camera rests `restingDistance(fov)` behind them at the city's own pitch - and for a whole morning the pose put that camera
   inside the airport's own merged geometry, with nothing between the lens and the avatar for the camera collision to detect.

   It runs on the node-side city builder, so it covers every city in the gate without a browser, and it uses a real triangle
   raycast rather than bounding boxes: merged buffers (the airport, the lamps, the benches) each carry a bounding box the size
   of the city, so a box test says every point is inside all of them. That is exactly how this hid.

   #541 the reviewer was right that the first version tested a narrower pose than it claimed. It used one distance (8.85,
   the desktop resting distance) and one pitch (0.05), and it covered only the air arrival. Now every arrival descriptor the
   transit path can use is tested - airport with its own yaw, the road gate and the ferry with the player facing the city
   centre - at both fields of view the camera can be solved for (55 in play, 72 in the narrow-phone preview), at the pitch
   the city actually sets (0.12 for the hub, 0.05 elsewhere).

   What that found: 174 cases, and two blocked, both at the 72 degree field of view - New York at 1.23 m and Amsterdam at
   0.25 m. Neither is reachable in the live game: `baseFov()` returns 72 only in the Prague preview path, so play always
   solves at 55, where every city is clear. They are recorded here rather than fixed, and the test fails if a third appears.
*/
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
const { restingDistance } = await import('../public/assets/framing.js');

const NEAR = 1.5;
const ids = Object.keys(CITY_DEFS);
const bad = [], missing = [];
let checked = 0;
/* the two the parameterisation found, both in the preview field of view; see the header */
const KNOWN = new Set(['newyork/air/fov72', 'amsterdam/air/fov72']);

for (const id of ids) {
  let w;
  try { w = await buildCity(new THREE.Scene(), id); } catch (e) { missing.push(id + ':build'); continue; }
  w.group.updateMatrixWorld(true);
  const pitch = id === 'elysiumhub' ? .12 : .05;
  const gy = (x, z) => (w.groundY ? w.groundY(x, z) : 0);
  const pts = [];
  const ap = (w.airports && w.airports[0]) || w.airport;
  if (ap && ap.arrive) pts.push(['air', ap.arrive[0], ap.arrive[1], ap.yaw === undefined ? Math.PI : ap.yaw]);
  for (const [kind, g] of [['gate', w.roadGate], ['ferry', w.ferry]]) {
    if (g && g.arrive) pts.push([kind, g.arrive[0], g.arrive[1], Math.atan2(-g.arrive[0], -g.arrive[1])]);
  }
  for (const [kind, px, pz, yaw] of pts) for (const fov of [55, 72]) {
    const DIST = restingDistance(fov);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cx = px - Math.sin(yaw) * cp * DIST, cz = pz - Math.cos(yaw) * cp * DIST;
    const cy = gy(px, pz) + 1.55 + sp * DIST;
    const dir = new THREE.Vector3(px - cx, gy(px, pz) + .8 - cy, pz - cz);
    const d = dir.length(); dir.normalize();
    const rc = new THREE.Raycaster(new THREE.Vector3(cx, cy, cz), dir, 0, Math.max(0, d - .4));
    const hit = rc.intersectObject(w.group, true).find(h => h.object.visible);
    checked++;
    if (hit && hit.distance < NEAR) {
      const key = id + '/' + kind + '/fov' + fov;
      if (!KNOWN.has(key)) bad.push(`${key}: ${hit.distance.toFixed(2)} m to ${hit.object.geometry.type}`);
      else if (fov === 55) bad.push(`${key}: reachable in play and blocked at ${hit.distance.toFixed(2)} m`);
    }
  }
}

assert.ok(checked >= 100, `the check has to cover every arrival point in every city (checked ${checked}, skipped ${missing.join(',')})`);
assert.deepEqual(bad, [], 'no arrival camera sits inside or within 1.5 m of the city geometry: ' + bad.join('; '));
console.log(`arrival camera clear: ${checked} arrival cases checked across ${ids.length - missing.length} cities, 0 blocked in play (${missing.length} cities with no build)`);

/* #543 the two exemptions above rest on "72 degrees is unreachable in play", and until now that lived only in a comment. Pin
   the premise itself: the play camera solves its distance from baseFov(), and baseFov() is 55 for every player - the 72
   branch is the local Prague preview, which app.js sets false for a real session. If a later change makes 72 reachable, this
   fails and the two whitelisted cities come back into scope instead of staying quietly exempt. */
import { readFileSync as _read } from 'node:fs';
const _app = _read(new URL('../public/app.js', import.meta.url), 'utf8');
const _fov = _app.match(/function baseFov\(\) \{ return ([^;]+); \}/);
assert.ok(_fov, 'baseFov is one line and readable');
/* #1512 the narrow-phone preview branch was the only thing that moved this number, and the flag behind it was assigned once, to
   false. The removal is asserted, not the branch. */
assert.match(_fov[1], /^\s*55\s*$/, 'baseFov resolves to 55 for play, and there is no second branch to disagree with it');
assert.match(_app, /cam\.dist = restingDistance\(baseFov\(\)\)/, 'the play camera distance is solved from it, so baseFov is the field of view that matters');
