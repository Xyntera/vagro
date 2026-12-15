/* The spawn is on the pavement, by the same rule in every city.

   Main, 5:04pm: "a player standing in the centre of a wide road will always have asphalt in the bottom third of the frame ...
   and a person does not stand in the middle of a road." 5:31pm: "The pavement spawn should also be the same relationship in
   every city rather than a hand-placed point per city, or the next city added will get it wrong." */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

/* the same browser-URL and canvas harness the post-pass tests use, so cities.js can be built in node */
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

const cities = ['lima', 'paris', 'marrakesh', 'lisbon', 'nairobi', 'seoul', 'amsterdam'];
let offRoad = 0, centre = [], blocked = [];
for (const id of cities) {
  const w = await buildCity(new THREE.Scene(), id);
  const sp = w.spawn;
  assert.ok(sp && Number.isFinite(sp.x) && Number.isFinite(sp.z), id + ' has a spawn');
  if (sp.x !== 0) offRoad++;
  else centre.push(id);
  const hit = (w.colliders || []).some(c => Math.hypot(c.x - sp.x, c.z - sp.z) < (c.r || Math.max(c.hw || 0, c.hd || 0)) - .001);
  if (hit) blocked.push(id);
}
assert.ok(offRoad >= cities.length - 2, 'the spawn is off the centreline in nearly every city: off-road in ' + offRoad + ' of ' + cities.length + ', centre in ' + centre.join(','));
assert.deepEqual(blocked, [], 'and never inside a collider: ' + blocked.join(','));

/* the rule is a relationship in the source, not a coordinate: it steps out from the centreline and asks the city's own road */
const src = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
assert.match(src, /for \(let d = 6\.4; d <= 9\.2; d \+= \.4\)/, 'the offset is searched, not written per city');
assert.match(src, /if \(onRoad\(x, z\)\) continue;/, 'and it asks this city where its own asphalt is');

/* #454 the spawn is chosen by probing the camera's own space against the merged scene, not by a list of known obstacles.
   Main, 5:49pm: "Do not publish the lamp positions ... the next thing a pavement spawn steps into will be a tree, a bench or a
   bin, none of which is in that list." */
for (const id of ['lima', 'paris', 'marrakesh']) {
  const w = await buildCity(new THREE.Scene(), id);
  assert.ok(w.spawnProbe, id + ' records how its spawn was chosen');
  assert.ok(Number.isFinite(w.spawnProbe.tried) && w.spawnProbe.tried >= 1, id + ' tried at least one candidate');
  assert.equal(typeof w.spawnProbe.fallback, 'boolean', id + ' records whether it fell back to the centreline');
  /* the probe is the reason the spawn moved off the centreline, or the reason it could not */
  if (!w.spawnProbe.fallback) assert.notEqual(w.spawn.x, 0, id + ' a non-fallback spawn is off the centreline');
  else assert.equal(w.spawn.x, 0, id + ' a fallback spawn is the centreline');
}
const probeSrc = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
/* #538 the probe collects the meshes it will test once, in traversal order, and reuses their world boxes instead of
   walking the world again for every arm step: the same objects, the same order, the same answer, without rebuilding the
   same boxes 14,225 times for one city. The broad phase is unchanged in what it asks. */
assert.match(probeSrc, /world\.traverse\(o => \{ if \(o\.isMesh && o\.visible && o\.geometry\) scanMeshes\.push/, 'the probe walks the real merged geometry');
assert.match(probeSrc, /if \(!bb\.intersectsBox\(cb\)\) continue;/, 'broad phase: bounding boxes against the corridor box, which cannot miss an overlapping object');

assert.match(probeSrc, /const R = 2\.5, gy = \.62;/, 'the probe carries its own radius and ground height');
/* #475 the dead camBack constant is gone. It held the hub's 8.85 hard-coded, which is the value whose reuse in every city was
   #459, so this line now pins the fix instead: the arm is the city's own solved camera distance. */
assert.match(probeSrc, /const CAM_DIST = restingDistance\(PROBE_FOV\)/, 'the cylinder is round the camera this city will actually use, at the field of view the probe reports');
assert.match(probeSrc, /full\.spawnProbe = spawnProbe;/, 'and the outcome is carried on the world for a rig to read');

/* #454 the player is put where the probe chose, not where the pre-merge descriptor did. Measured live before this: Lima's
   descriptor said (-6.4, 10) while the player stood at (6.4, 10), the side the probe had just rejected. */
const appSrc = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(appSrc, /state\._spawnFrom = \{ x: sp0\[0\], z: sp0\[1\] \}/, 'the early hand-off remembers where it put the player');
assert.match(appSrc, /Math\.hypot\(player\.x - from\.x, player\.z - from\.z\) < \.8/, 'and the probed spawn corrects it only if he has not walked');
assert.match(appSrc, /window\.__spawnMoved = \{ from:/, 'the correction is recorded for a rig');
