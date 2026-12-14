/* A channel between phases carries a version, or it carries a lie.

   Main, 6:36pm: "`globalThis.__vagroLibrarySpots` is written at A, rewritten at D by the spawn clearance, and read at E, with
   nothing checking that what it reads belongs to the world it is mounting. Stamp it with a build generation and have the
   mount refuse a list from another generation."

   #465 shipped the stamp and the refusal. Nothing asserted either one, so deleting the stamp, deleting the refusal, or
   publishing a list without a generation all left the suite green - the shape this file exists to close. The first block
   builds two real cities and checks the published list carries the generation of the build that wrote it; the second
   checks the mount reads the generation and refuses a list that belongs to another build.

   What this cannot see: the guard passes when `world.buildGen` is undefined (fail-open), and no test here mounts a world in
   a browser. Both are named in the PR, not asserted. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');

/* the stamp exists at both ends: the build gives the world a generation, and the publish copies it onto the channel */
assert.match(cities, /const BUILD_GEN = \(globalThis\.__vagroBuildGen = \(globalThis\.__vagroBuildGen \|\| 0\) \+ 1\);/,
  'the build takes a generation of its own');
assert.match(cities, /full\.buildGen = BUILD_GEN;/, 'and stamps it on the world it returns, which is what the mount compares against');
assert.match(cities, /globalThis\.__vagroLibrarySpotsGen = BUILD_GEN;/, 'the published list carries the generation of the build that wrote it');

/* the mount refuses a list from another generation rather than mounting it, and refuses a world that has no generation at
   all: fail closed (#487). An exemption for `buildGen === undefined` protected exactly the world that should have been
   refused, and the provisional core now carries the generation instead of relying on it. */
assert.match(app, /const sameGen = !!world && world\.buildGen !== undefined && world\.buildGen === globalThis\.__vagroLibrarySpotsGen;/,
  'the mount compares the list\'s generation with the world it is about to mount, and a world without one does not pass');
assert.ok(!/world\.buildGen === undefined \|\|/.test(app), 'there is no longer an exemption for a world with no generation');
assert.match(app, /const spots = \(sameCity && sameGen\) \? published : \[\];/,
  'and reads the list only when both the city and the generation match, so a stale list is never mounted');
assert.match(app, /if \(sameCity && published\.length && !sameGen\) window\.__libSpotsRefused = \{ want: \(world && world\.buildGen\) \|\| null, got: globalThis\.__vagroLibrarySpotsGen \|\| null \};/,
  'a refusal leaves a fact a rig can read, and only when there was a list to refuse');

/* 2. two real builds: each gets its own generation, and the channel carries the last one written */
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

/* 1. the provisional world the early hand-off publishes carries this build's generation, so the mount never has to decide
   what a world with no generation means. `buildCity(scene, id, pace, onEarly)` calls onEarly with a fresh core descriptor
   before the merge; that object used to have no buildGen at all. */
{
  let provisional = null;
  const { buildCity } = await import('../public/cities.js');
  const prov = await buildCity(new THREE.Scene(), 'nairobi', undefined, async d => { provisional = d; });
  assert.ok(provisional, 'the early hand-off publishes a core descriptor');
  assert.ok(Number.isInteger(provisional.buildGen), 'and it carries a generation, got ' + JSON.stringify(provisional.buildGen));
  assert.equal(provisional.buildGen, prov.buildGen, 'the same generation the finished world carries');
}

const lima = await buildCity(new THREE.Scene(), 'lima');
const afterLima = { gen: globalThis.__vagroLibrarySpotsGen, city: globalThis.__vagroLibrarySpotsCity };
const paris = await buildCity(new THREE.Scene(), 'paris');

assert.ok(Number.isInteger(lima.buildGen) && Number.isInteger(paris.buildGen), 'a build stamps an integer generation');
assert.equal(afterLima.gen, lima.buildGen, 'the list Lima published carries Lima\'s own generation');
assert.equal(afterLima.city, 'lima', 'and names the city it belongs to');
assert.notEqual(paris.buildGen, lima.buildGen, 'a second build gets a different generation: ' + lima.buildGen + ' then ' + paris.buildGen);
assert.equal(globalThis.__vagroLibrarySpotsGen, paris.buildGen, 'the channel now carries the generation of the last build, not Lima\'s');

/* the refusal itself is asserted in the source block above, because the mount cannot be called from here without a browser.
   This file therefore does NOT re-implement the comparison and assert on its own copy - that was a tautology (main, 3:14am):
   a second copy of a rule agrees with itself whatever the real one does. What the builds above prove is the input the rule
   reads: two generations that differ, and a channel that carries the last one written. */
