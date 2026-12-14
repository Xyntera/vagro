/* The landmark's collider shape comes from the base, not from the base's box.

   Reviewer, 10:27pm on #449: "You compute aspect = hw/hd and discArea/boxArea > .72. For any square AABB that ratio is exactly
   PI/4 = 0.785, which passes .72, and a square and a circle have the same AABB by construction, so the test reduces to 'the AABB
   is square'. It is right for Athens ... It is wrong for a square base: you push a disc of radius hw, which is the inscribed
   circle, so the base's corners stand 0.414 x hw outside the collider and a player can walk into the visible corner."

   The first block is the decision on its own, with the square the old test got wrong. The second builds real cities and checks
   the two ends of the range are still where they should be: a twelve-sided round base gets a disc, a wide rectangular facade
   gets a box. */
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
const { buildCity, baseShape } = await import('../public/cities.js');

/* a twelve-sided base of radius 13.5, which is Athens, is round */
const twelve = Array.from({ length: 12 }, () => 13.5);
assert.equal(baseShape(twelve).round, true, 'twelve equal radii are a circle');

/* a square base is not round. This is the case the old AABB test called round: its box is square and its area ratio is PI/4. */
const square = [8, 11.31, 8, 11.31, 11.31, 8, 11.31, 8, 8, 11.31, 11.31, 8];
const sq = baseShape(square);
assert.equal(sq.round, false, 'a square base is a box, not a disc: roundness ' + sq.roundness);
assert.ok(sq.roundness > 1.4, 'and its spread is about sqrt(2): ' + sq.roundness);

/* too few points to judge is a box, the safe direction */
assert.equal(baseShape([5, 5]).round, false, 'two points cannot say "circle"');

/* the built worlds: Athens keeps its disc, and a wide facade keeps its box */
const findLm = w => (w.colliders || []).find(c => c && c.h === 999 && Math.abs(c.x) < 30 && Math.abs(c.z + 26) < 26);
const athens = findLm(await buildCity(new THREE.Scene(), 'athens'));
assert.ok(athens, 'athens has a landmark collider');
assert.equal(typeof athens.r, 'number', 'athens is a twelve-sided base and stays a disc: ' + JSON.stringify(athens));
const lima = findLm(await buildCity(new THREE.Scene(), 'lima'));
assert.ok(lima, 'lima has a landmark collider');
assert.equal(typeof lima.hw, 'number', 'lima is a wide facade and stays a box: ' + JSON.stringify(lima));
