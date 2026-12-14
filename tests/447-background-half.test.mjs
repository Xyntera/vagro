/* The background half, which placed nothing at all and said so to nobody.

   Measured on the live build before this test: Lima had 4 empty prop spots, the plan's rest set carried 9 prop records, and over
   90 s of walking the player received 0 extra models, 0 extra glb requests and 0 extra bytes. The cause was one identifier:
   the placement callback used `record` without destructuring it, so every placement threw a ReferenceError and the catch below
   swallowed it - by design, because art is optional and the player must never hear about it. A silent catch is exactly how an
   undefined variable survives. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* 1. the callback hands the whole model to the module, which is where the record comes from. The seam itself is tested by
   calling it in node (tests/449), because a grep cannot tell a free variable from a bound one. */
assert.match(app, /loadRest\(\{ slice: \[\], rest: bgPool \}, loadModel, model =>/,
  'the background callback receives the loader\'s model object');
assert.match(app, /placeBackgroundModel\(model, spot,/, 'and places it through the module');

/* 2. every identifier the callback uses is one it was handed: the placement body must not reference a free variable that only
   exists in the slice loop above it */
const body = app.slice(app.indexOf('loadRest({ slice: [], rest: bgPool }'), app.indexOf('}, 6000);'));
assert.ok(!/\bpl\./.test(body), 'the body does not reach for the slice loop\'s placement variable');
assert.ok(!/flattenToCity\(o, LIBRARY_TINT, record\)/.test(body), 'the placement is not written inline any more');

/* 3. the failure is recorded instead of swallowed. The player still hears nothing, which is the point of the catch */
assert.match(app, /window\.__libBgError = String\(\(e && e\.message\) \|\| e\)/, 'a dead background fetch leaves a trace a rig can read');
assert.ok(!/\}\)\.catch\(\(\) => \{ \/\* art is optional/.test(app), 'the empty catch is gone');

/* 4. the loader records why a model could not be placed, and both halves now read that record. The ReferenceError that hid here
   was written into `failed` on every model and dropped on the floor: the catch was not the only silence. */
assert.match(app, /window\.__libBgResult = \{ loaded: res\.loaded, failed:/, 'the background half keeps the reasons it failed');
assert.match(app, /window\.__libFailedWhy = failed\.slice\(0, 6\)/, 'and so does the slice');
const loader = readFileSync(new URL('../public/assets/library-loader.js', import.meta.url), 'utf8');
assert.match(loader, /why: 'place: '/, 'the loader distinguishes a placement throw from a load failure');

/* 5. the loader's own failure list is read, not dropped: loaded, failed and the first reason. The ReferenceError landed in that
   list on every model and the caller threw the list away, so the window trace for it was empty. */
assert.match(app, /window\.__libBgResult = \{ loaded: res\.loaded, failed: \(res\.failed \|\| \[\]\)\.length, first: \(res\.failed \|\| \[\]\)\[0\] \|\| null \}/,
  'the background half reports what it loaded and what it could not');
assert.match(app, /window\.__libColliderFailed = String\(\(e && e\.message\) \|\| e\)/, 'the prop collider catch leaves a fact behind');
