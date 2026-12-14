/* A base that is one box is a box, and this fixture is a real box rather than a list of radii I chose.

   Reviewer, 10:57pm on #465: "A BoxGeometry's 24 vertices are all at its corners, so their XZ radii are all hypot(hx,hz) -
   identical - and roundness is exactly 1.0, so it classifies round and pushes a disc of radius hx, the inscribed circle, and the
   corners stand 0.414 x hx outside the collider again ... The exact discriminator: compare the largest vertex radius to the box's
   own half-width. Circle or 12-gon, largest radius equals hw; square box, it is hw x root 2."

   So the fixture is built from a BoxGeometry's own position attribute, the way the builder reads a landmark's base. */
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
const { baseShape } = await import('../public/cities.js');

/* the radii a real BoxGeometry produces, and its own half-extents */
const radiiOf = (geo) => { const p = geo.attributes.position, v = new THREE.Vector3(), out = [];
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); out.push(Math.hypot(v.x, v.z)); } return out; };

const square = new THREE.BoxGeometry(16, 10, 16);
const sq = baseShape(radiiOf(square), 8, 8);
assert.equal(sq.round, false, 'one square box is a box, not a disc: ' + JSON.stringify(sq));

const long = new THREE.BoxGeometry(20, 10, 6);
const lg = baseShape(radiiOf(long), 10, 3);
assert.equal(lg.round, false, 'one rectangular box is a box: ' + JSON.stringify(lg));

/* a twelve-sided cylinder of radius 13.5 is Athens. Its AABB half-width is 13.5, not the apothem 13.04: three.js starts the
   first vertex at theta 0, so a vertex sits on the +x axis and the box reaches the circumradius. Reviewer, 12:15am: the fixture
   was handing it the apothem, a box the builder would never pass. With the real half-width the ratio is exactly 1. */
const twelve = new THREE.CylinderGeometry(13.5, 13.5, 10, 12);
const box12 = new THREE.Box3().setFromBufferAttribute(twelve.attributes.position);
const tw = baseShape(radiiOf(twelve), (box12.max.x - box12.min.x) / 2, (box12.max.z - box12.min.z) / 2);
assert.ok(Math.abs((box12.max.x - box12.min.x) / 2 - 13.5) < 1e-9, 'the twelve-gon fixture half-width is its own AABB, 13.5');
assert.equal(tw.round, true, 'a twelve-sided base is round: ' + JSON.stringify(tw));
