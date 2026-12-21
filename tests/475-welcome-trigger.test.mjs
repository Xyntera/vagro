/* The welcome fires on the landmark's own footprint, and the hub's projection is one function.

   Main, 12:56am: "the arrival test is dist <= state._lmR + 1.5 where dist is distance to the plaza centre (0,-26) ... where the
   base is round and the ring sits inside the disc, landmarkArrivalR < r - 4 < r - .95, so it is unreachable in every direction
   and the welcome never fires at all. So: replace the plaza-centre test with a distance test against the landmark's own footprint
   boundary, 1.5 m of clearance from the collider ... Keep the ring exactly as it is."

   The 21 cities measured on 14 Dec, kept here as a record rather than an assertion: with the plaza-centre test, a ring inside the
   wall is unreachable wherever min(hw,hd) + .55 <= landmarkArrivalR + 1.5 - mumbai r6.50, delhi r6.53, london r5.50, paris r3.97,
   tokyo r3.60, sydney r9.10, rio r8.38, cairo r10.11, capetown r5.67, singapore r4.90, istanbul r11.50, rome r17.50, bangkok
   r8.22, hongkong r3.75, losangeles r8.00, mexicocity r11.10, amsterdam r7.66, marrakesh r3.38, jakarta r4.70, kualalumpur r5.00,
   elysiumhub r5.40. If a change ever makes the trigger depend on the ring again, that list is what breaks. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
const { standingPoint, gapToBase } = await import('/spawn-ring.js');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* 1. the trigger reads the footprint gap, not the plaza centre */
/* #1424y the clearance is a named constant now, because the chip subtracts the same one so its number reaches 0 at the arrival.
   The property is unchanged and still pinned: 1.5 m of clearance from the collider. */
assert.match(app, /const STAMP_RING = 1\.5;/, 'the clearance is 1.5 m, and it has a name');
assert.match(app, /gapToBase\(player\.x, player\.z, worldData && worldData\.landmarkBase\) <= STAMP_RING/,
  'the welcome fires on the landmark footprint, STAMP_RING of clearance from the collider');
assert.ok(!/dist <= state\._lmR \+ 1\.5/.test(app), 'and the plaza-centre test is gone');

/* 2. the base is exposed beside the ring, so the trigger and any test can read it */
for (const id of ['lima', 'paris', 'elysiumhub']) {
  const w = await buildCity(new THREE.Scene(), id);
  const b = w.landmarkBase;
  assert.ok(b && typeof b.x === 'number' && typeof b.hw === 'number', id + ' exposes its landmark base: ' + JSON.stringify(b));
  assert.equal(typeof w.landmarkArrivalR, 'number', id + ' still carries the ring as a placement rule');
}

/* 3. the gap is 0 inside the footprint and grows outside it, so the trigger is reachable where the collider stops the player */
{
  const w = await buildCity(new THREE.Scene(), 'lima');
  const b = w.landmarkBase;
  assert.equal(gapToBase(b.x, b.z, b), 0, 'the centre is inside the footprint');
  assert.ok(gapToBase(b.x + b.hw + 1.4, b.z, b) < 1.5, 'a point 1.4 m outside the wall is within the trigger');
  assert.ok(gapToBase(b.x + b.hw + 2.0, b.z, b) > 1.5, 'and 2 m outside is not');
}

/* 3b. #476 the disc branch: the hub's base is a disc, and it is the shape the live check used, so it gets its own assertion */
{
  const w = await buildCity(new THREE.Scene(), 'elysiumhub');
  const b = w.landmarkBase;
  assert.equal(b.round, true, 'the hub base is round: ' + JSON.stringify(b));
  assert.equal(typeof b.r, 'number', 'and carries a disc radius');
  assert.equal(gapToBase(b.x, b.z, b), 0, 'the disc centre is inside');
  assert.ok(gapToBase(b.x + b.r + 1.4, b.z, b) < 1.5, '1.4 m outside the disc is within the trigger');
  assert.ok(gapToBase(b.x + b.r + 2.0, b.z, b) > 1.5, '2 m outside is not');
}

/* 3c. #476 every city exposes a base: a null here is indistinguishable from "no landmark" because gapToBase returns Infinity and
   the welcome would silently never fire, which is the failure #475 fixed, moved rather than removed */
{
  const { CITY_DEFS } = await import('../public/cities.js');
  /* #477 main, 1:33am: the catch used to continue, so a build that threw was silently absent from the list this asserts is empty -
     green in exactly the case it exists to catch. A throw is now its own failure. And the full list is the expensive part of the
     suite (about 0.5 s per city), so the default run covers a sample and VAGRO_SLOW=1 covers every city. */
  const all = Object.keys(CITY_DEFS);
  /* #478/#479 slice(0,10) was declaration order, the same ten every run, and it was heavy with the cities that had been broken -
     rome, istanbul and mexicocity, the largest bases, were never checked. A stride alone does not fix that either: i % 3 === 0 is
     the same thirteen every run. So the offset rotates between runs (VAGRO_STRIDE_OFFSET, 0 by default) and the deploy gate runs
     the whole list, which is what actually guarantees every city once per release. */
  const off = Number(process.env.VAGRO_STRIDE_OFFSET) || 0;
  const list = process.env.VAGRO_SLOW === '1' ? all : all.filter((_, i) => (i + off) % 3 === 0);
  /* #480 a failure has to be reproducible, so say which third this run checked rather than leaving it to be inferred */
  console.log('# cities checked: ' + list.join(',') + (process.env.VAGRO_SLOW === '1' ? ' (all)' : ' (offset ' + off + ')'));
  const missing = [], threw = [];
  for (const id of list) {
    let w;
    try { w = await buildCity(new THREE.Scene(), id); } catch (e) { threw.push(id + ': ' + (e && e.message)); continue; }
    if (!w.landmarkBase || typeof w.landmarkBase.x !== 'number') missing.push(id);
  }
  assert.deepEqual(threw, [], 'no city failed to build: ' + threw.join('; '));
  assert.deepEqual(missing, [], 'every city checked exposes landmarkBase: missing ' + missing.join(','));
}

/* 4. one projection: the client and the probe both call the shared function, and neither keeps a copy */
assert.match(app, /const p = standingPoint\(x, z, r \+ 4\);/, 'firstRunSpawn calls the shared projection');
const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
assert.match(cities, /const standing = \(x, z\) => standingPoint\(x, z, ringR\)/, 'and so does the probe');
assert.ok(!/const k = ringR \/ d;/.test(cities), 'the probe keeps no copy of the arithmetic');
