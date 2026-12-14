/* The background half, which placed nothing at all and said so to nobody.

   Measured on the live build before this test: Lima had 4 empty prop spots, the plan's rest set carried 9 prop records, and over
   90 s of walking the player received 0 extra models, 0 extra glb requests and 0 extra bytes. The cause was one identifier:
   the placement callback used `record` without destructuring it, so every placement threw a ReferenceError and the catch below
   swallowed it - by design, because art is optional and the player must never hear about it. A silent catch is exactly how an
   undefined variable survives. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* 1. the callback is handed the record it tints with */
assert.match(app, /loadRest\(\{ slice: \[\], rest: bgPool \}, loadModel, \(\{ object, record \}\)/,
  'the background callback destructures record, because it passes record to the tint');
assert.ok(!/loadRest\(\{ slice: \[\], rest: bgPool \}, loadModel, \(\{ object \}\)/.test(app),
  'and there is no variant left that destructures the object alone');

/* 2. every identifier the callback uses is one it was handed: the placement body must not reference a free variable that only
   exists in the slice loop above it */
const body = app.slice(app.indexOf('loadRest({ slice: [], rest: bgPool }'), app.indexOf('}, 6000);'));
assert.ok(body.includes('flattenToCity(o, LIBRARY_TINT, record)'), 'the body still tints with the record');
assert.ok(!/\bpl\./.test(body), 'the body does not reach for the slice loop\'s placement variable');

/* 3. the failure is recorded instead of swallowed. The player still hears nothing, which is the point of the catch */
assert.match(app, /window\.__libBgError = String\(\(e && e\.message\) \|\| e\)/, 'a dead background fetch leaves a trace a rig can read');
assert.ok(!/\}\)\.catch\(\(\) => \{ \/\* art is optional/.test(app), 'the empty catch is gone');
