/* #1424y two players standing together, one pixel, one tap: the NEARER one must win, and it must win the same way every frame.

   Measured on the shipped door (9607e5e2) with three players: two hit targets shared 1936 px2 at one point, both carried z-index
   1987, and elementFromPoint returned the FARTHER player's target - because the value was quantised to whole units of depth, so two
   players within half a unit of each other tied, and with equal z-index the DOM order decides. That is a wrong-person defect in a
   social feature, and the card it opens looks correct, so nothing in a frame would catch it.

   Three properties, tested against the function itself rather than a copy of its source:
     (1) nearer is higher, at 0.01 units of depth - two players a third of a unit apart must not tie;
     (2) two players at EXACTLY the same distance still order, deterministically, by the id - this is the half a sub-unit fix alone
         would leave broken, and it is the half that was actually observed;
     (3) the value is a positive integer inside the z-index range.
   Fails on 9607e5e2, where stackValue does not exist: the value was an inline arrow inside placeNameTag, quantised to whole units,
   with no tie-break at all. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, bodyAt } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const at0 = app.indexOf('function stackValue(');
const src = app.slice(at0, app.indexOf('{', at0)) + bodyAt(app, at0, 'stackValue') + '\nreturn stackValue;';
const stackValue = new Function(src)();

const cam = (x = 0, y = 0, z = 0) => ({ position: { x, y, z } });
const at = (d, id, camera = cam()) => Number(stackValue(0, 0, -d, camera, id));

/* (1) nearer is higher, and a third of a unit is enough to separate two players */
assert.ok(at(2, 'p_a') > at(3, 'p_a'), 'the nearer player stacks above the farther one');
assert.notEqual(at(2, 'p_a'), at(2.33, 'p_a'), 'a third of a unit of depth is a different stacking value, not a tie');

/* (2) an exact tie in depth still orders, by the id, and the same way every time */
const tieA = at(2.5, 'p_b44bc53ff3f6683553'), tieB = at(2.5, 'p_8ff2a26ec6ce3d130d');
assert.notEqual(tieA, tieB, 'two players at exactly the same distance do not tie - the id breaks it');
assert.equal(at(2.5, 'p_b44bc53ff3f6683553'), tieA, 'and the order is stable across calls, not an accident of creation order');
assert.equal(at(2.5, 'p_8ff2a26ec6ce3d130d'), tieB, 'for both players');

/* the depth still dominates the tie-break: a nearer player with the "worse" id is still on top */
assert.ok(at(2, 'p_zzz') > at(2.01, 'p_aaa'), 'depth decides first, the id only breaks an exact tie');

/* (3) a positive integer inside the z-index range, so it can never fall behind the page background */
for (const v of [at(0, 'p_x'), at(500, 'p_y'), at(100000, '')]) {
  assert.ok(Number.isInteger(v) && v >= 0 && v <= 2147483647, 'stacking value is a positive integer inside the z-index range: ' + v);
}

/* and the one place that matters: the plate and the hit target share the value, so the name you see and the target you tap are the
   same player when two overlap */
const place = bodyOf(app, 'function placeNameTag(');
assert.match(place, /const stack=stackValue\(x,y,z,camera,/, 'placeNameTag takes its stacking value from stackValue');
assert.match(place, /tag\.el\.style\.zIndex=stack;/, 'the plate uses it');
assert.match(place, /h\.style\.zIndex=stack;/, 'and so does the hit target');

console.log('door stacking: nearer wins at sub-unit depth, an exact tie breaks by id, and both targets share the value');
