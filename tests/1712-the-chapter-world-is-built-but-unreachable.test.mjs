/* #1711 THE CHAPTER'S MESH EXISTS AND NOTHING CAN REACH IT YET.

   Two properties, and the second is the one that keeps a half-built chapter out of the live game:

   1. the world is built FROM the geometry rather than beside it, so the mesh cannot drift from the numbers the pins already hold
      (2.4 m first gap, 6.1 m wide gap, a 0.8 m ledge, a 1.5 m pillar, a 2.5 m drop);
   2. nothing in the client loads it - no menu entry, no URL parameter - because the last piece of the wiring is the player step,
      and a chapter a player can walk into before the floor reaches the player is worse than one that does not exist.

   When the spawn lands, this file's second test is the one that changes, deliberately, in the same commit as the wiring. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const world = read('public/chapter-world.js');
const gap = read('public/chapter-gap.js');
const app = read('public/app.js');
const html = read('public/index.html');

test('the chapter world is built from the chapter geometry, not beside it', () => {
  assert.match(world, /from '\/chapter-gap\.js'/, 'it imports the geometry');
  assert.match(world, /buildChapterArea\(\)/, 'and builds from the area description');
  assert.match(world, /floorAt/, 'the floor under the player comes from the geometry too');
  /* the heights are not restated: the ledge and the pillar get their tops from the platforms, and the drop from the holes */
  const platformsLoop = bodyOf(world, 'for (const p of area.platforms) {');
  assert.match(platformsLoop, /h: p\.top/, 'each platform carries its own top height, taken from the geometry');
  assert.ok(!/0\.8\s*[,)]/.test(platformsLoop), 'and no platform height is written into the mesh code by hand');
});

test('the holes are geometry a player falls into, not colliders they bump into', () => {
  const holesLoop = bodyOf(world, 'for (const h of area.holes) {');
  assert.ok(!/colliders\.push/.test(holesLoop), 'nothing in a hole becomes a blocker');
  assert.match(holesLoop, /ramp/, 'each hole is drawn with the way out of it');
  assert.match(world, /colliders\.push\(\{ x: \(p\.x0 \+ p\.x1\) \/ 2/, 'only the platforms are colliders');
});

test('it returns the same world shape a city returns, so the client cannot tell the difference', () => {
  const city = bodyOf(read('public/world.js'), 'return {\n    group: world, colliders, itemSpots, places, clouds, butterflies, roadAsphalt, roads, roadGate,');
  for (const k of ['group', 'colliders', 'itemSpots', 'places', 'stage', 'groundY', 'clamp', 'inWater']) {
    assert.ok(new RegExp('(^|[^A-Za-z])' + k + '([^A-Za-z]|$)').test(city), 'the city world provides ' + k);
    assert.ok(new RegExp('(^|[^A-Za-z])' + k + '([^A-Za-z]|$)').test(world), 'and so does the chapter world');
  }
  /* the world falls back to ground level outside the strip rather than to null: a null floor is a player under the world */
  assert.match(world, /f === null \? AREA\.ground : f/, 'outside the strip the floor is ground level, never null');
});

test('and nothing in the client can reach it yet', () => {
  /* the guard that keeps a half-built chapter out of the live game. It is not a style rule: the chapter is the first world whose
     floor changes under the player, and until the player step reads that floor, walking into it would put a player inside the
     ground. This test changes in the same commit that wires the spawn, on purpose. */
  /* #1253 THE PIN WAS ON THE WORD, NOT THE PROPERTY. It said the app never mentions the chapter, which passed until the player
     step learned to read a chapter floor - and that guard is not a way in: it runs only when the world in front of the player
     already says it is the chapter, and nothing can put such a world in front of them. What has to stay true is that nothing
     LOADS the chapter: no import, no city id, no URL, no menu entry. */
  assert.ok(!/from '[^']*chapter-world\.js'/.test(app), 'the app does not import the chapter world');
  /* a city id is a quoted string, so the property is "no quoted chapter id anywhere", not "no call shaped like the one I
     imagined": my first version of this line missed `loadCity(0 ? 'chapter' : r.city)`, which is exactly the kind of entry path
     it was written to catch. */
  assert.equal((app.match(/['"]chapter['"]/g) || []).length, 0, 'no quoted chapter id anywhere in the app');
  assert.ok(!/chapter/i.test(html), 'the page does not mention it at all, so there is no menu entry and no link');
  /* the one reference the app is allowed: the guarded floor read, which cannot run unless a chapter world is already loaded */
  const refs = (app.match(/worldData\.chapter/g) || []).length;
  assert.equal(refs, 1, 'exactly one reference, the floor guard, and no other');
  /* and nothing imports the module: a file nobody imports is a file nobody can reach, which is the property, not the absence of
     the word */
  const files = readdirSync(new URL('../public/', import.meta.url)).filter(f => f.endsWith('.js') && f !== 'chapter-world.js');
  const importers = files.filter(f => /from '[^']*chapter-world\.js'/.test(read('public/' + f)));
  assert.deepEqual(importers, [], 'no client file imports the chapter world yet');
  assert.ok(files.length > 20, 'the sweep looked at the real client: ' + files.length + ' files');
});
