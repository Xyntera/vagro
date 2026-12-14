/* The background placement as a seam, called in node with a real record and a real spot.

   Main, 5:12pm, on the previous test: "it greps app.js and its free-variable check only asserts that the literal `pl.` does not
   appear in the callback body, so any other out-of-scope identifier passes. That is the rule 1 shape ... Move the placement
   callback into the module as a function taking ({ object, record }, spot) and call it in node with a real record and a real
   spot, asserting it does not throw."

   So this calls the real function, with a record out of the real manifest, and asserts the record reaches the tint - which is
   the exact thing that was undefined for the whole life of the callback. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placeBackgroundModel } from '../public/assets/bg-place.js';
import { planLibrary } from '../public/assets/plan.js';

const manifest = JSON.parse(readFileSync(new URL('../public/assets/manifest.json', import.meta.url), 'utf8'));
const plan = planLibrary(manifest);
const record = plan.rest.concat(plan.slice).find(r => r.id === 'kaykit-city-builder-bits/box_A');
assert.ok(record, 'the manifest carries box_A');

/* a model object shaped like the loader's: an Object3D with a clone() */
function fakeModel() { return { clone: () => ({ position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { y: 0 } }) }; }
const added = [];
const parent = { add: o => added.push(o) };
const spot = { x: 4.03, z: -85.6, yaw: 1.2 };
let tinted = null;
const out = placeBackgroundModel({ object: fakeModel(), record }, spot,
  { parent, tint: '#ffb066', groundAt: () => 0.62, flatten: (o, tint, rec) => { tinted = rec; } });

assert.ok(out, 'a real record and a real spot place');
assert.equal(tinted, record, 'the record reaches the tint - the identifier that was undefined');
assert.deepEqual([out.position.x, out.position.y, out.position.z], [4.03, 0.62, -85.6], 'stood on the ground at the spot');
assert.equal(out.rotation.y, 1.2, 'turned to the spot yaw');
assert.equal(added.length, 1, 'added to the caller\'s parent');

/* and nothing missing throws: a missing model, record or parent is no placement, not an exception */
assert.equal(placeBackgroundModel(null, spot, { parent, flatten: () => {} }), null);
assert.equal(placeBackgroundModel({ object: fakeModel(), record }, null, { parent, flatten: () => {} }), null);
assert.equal(placeBackgroundModel({ object: fakeModel(), record }, spot, {}), null);

/* the app calls this module rather than its own copy, and the placement is no longer written inline */
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /placeBackgroundModel\(model, spot, \{ parent, tint: LIBRARY_TINT, groundAt, flatten: flattenToCity \}\)/,
  'the background half places through the module');
assert.ok(!/const o = object\.clone\(true\);\s*\n\s*flattenToCity\(o, LIBRARY_TINT, record\);/.test(app), 'and the inline copy is gone');
