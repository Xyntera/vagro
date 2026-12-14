/* The two rules about what a placed object may do to the player's view, and the call sites that have to pass them what they
   need. Main, 4:07pm and 4:19pm: the 40% rejection must happen where the spots are planned, in world terms, and the camera
   must not be pulled in by street furniture. The first version of this work measured the wrong thing - a parser of mine
   reported every model centre-origin when the game's own loader says every model is base-origin - so these tests read the
   same loader path the game uses (the manifest through plan.js), not a second opinion about it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frameFraction, avatarFraction, restingDistance, cameraColliders, MAX_FRAME_FRACTION, LIBRARY_PROPS_MOVE_CAMERA } from '../public/assets/framing.js';
import { planLibrary, forCity } from '../public/assets/plan.js';
import { planPlacements } from '../public/assets/place.js';
import { planCityArt } from '../public/assets/spots.js';

const read = p => readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');
const manifest = JSON.parse(read('assets/manifest.json'));
const plan = forCity(planLibrary(manifest), 'elysiumhub');

/* 1. the projection. A 4.32 m streetlight 7.4 m from the lens covers 0.56 of the frame height at fov 55, which is over the
   0.40 ceiling - the object that filled the hub's first frame, measured rather than seen. */
const lamp = plan.slice.concat(plan.rest).find(r => r.id === 'kaykit-city-builder-bits/streetlight');
assert.ok(lamp && lamp.height_m > 4, 'the manifest carries the streetlight height');
assert.ok(Math.abs(frameFraction(4.32, 7.4, 55) - 0.5606) < 0.002, 'projected fraction of a 4.32 m object at 7.4 m');
assert.ok(frameFraction(4.32, 7.4, 55) > MAX_FRAME_FRACTION);
assert.ok(frameFraction(0.45, 21.7, 55) < 0.05, 'a bench 21 m out is a detail, not the subject');
assert.equal(frameFraction(1, 0), 0, 'no distance, no claim');

/* 2. the resting distance is solved from the viewport, so the avatar reads the same on a phone and a desktop */
const d390 = restingDistance(390), d1440 = restingDistance(1440);
assert.ok(d390 > 4.5 && d390 < d1440, 'a phone rests closer than a desktop: ' + d390 + ' vs ' + d1440);
assert.ok(Math.abs(avatarFraction(d390, 55) - 0.24) < 0.01, 'avatar covers 24% of frame height on a phone, got ' + avatarFraction(d390, 55).toFixed(3));
assert.ok(Math.abs(d390 - 7.0) < 0.15, 'about 7 m on a 390-wide phone, got ' + d390);
assert.ok(Math.abs(avatarFraction(d1440, 55) - 0.19) < 0.01, 'avatar covers 19% on a desktop, got ' + avatarFraction(d1440, 55).toFixed(3));
assert.ok(restingDistance(120) >= 4.5, 'a narrow viewport is never a camera inside the avatar');
assert.equal(restingDistance(120, 90), 4.5, 'a wide lens that would solve below the floor is floored');

/* 3. the rejection happens at placement time, against the camera the player spawns behind */
const hubView = { x: 0, z: -7.6, fov: 55 }; /* the resting hub camera, 9 m behind the avatar at (0,-16.6) */
const spots = [
  { x: 0, z: -15, kind: 'lamp', yaw: 0 },   /* 7.4 m from the lens: rejected */
  { x: 9, z: -33, kind: 'bench', yaw: 0 },
  { x: 7.4, z: -20, kind: 'vehicle', yaw: 0 }
];
const placed = planPlacements('elysiumhub', spots, plan.slice, 24000, hubView);
assert.deepEqual(placed.placements.map(p => p.kind).sort(), ['bench', 'vehicle'], 'the lamp is not placed at all');
assert.equal(placed.rejected.length, 1);
assert.equal(placed.rejected[0].modelId, 'kaykit-city-builder-bits/streetlight');
assert.ok(placed.rejected[0].fraction > MAX_FRAME_FRACTION);
assert.equal(placed.placements.find(p => p.kind === 'bench').x, 9, 'an accepted spot keeps its exact coordinate');

/* 4. and it reaches the seam the game actually calls */
const seam = planCityArt('elysiumhub', spots, plan, 24000, hubView);
assert.equal(seam.slicePlacements.length, 2);
assert.equal(seam.rejected.length, 1);

/* 5. a placed prop never moves the camera. The footprint test keeps its floor of 3.4 m, so a 0.5 m footprint inside the arm
   used to pull the camera from 10 m to 3.9 m - the hub's flinch, caused by the streetlight's own collider. */
assert.equal(LIBRARY_PROPS_MOVE_CAMERA, false, 'street furniture does not move the camera');
const cols = [{ x: 0, z: -15, r: 0.48, h: 4.32, lib: 1 }, { x: 0, z: -26, r: 5.4, h: 999 }, { x: 8, z: -11, r: 1.9, h: 1.3 }];
const seen = cameraColliders(cols);
assert.equal(seen.length, 2, 'the placed prop is hidden from the camera test, the city building is not');
assert.ok(!seen.some(c => c.lib));

/* 6. the call sites that make the rules real. A rule that is exported and never passed its subject is a rule that does not
   run, so the wiring is asserted, not assumed. */
const app = read('app.js');
assert.match(app, /planCityArt\(city, spots, plan, budget, view\)/, 'the frame rule is handed the spawn camera');
assert.match(app, /const view = \{ x: _px - Math\.sin\(cam\.yaw\)/, 'that view is built from the camera, not the origin');
assert.match(app, /lib: 1 \}\)/, 'placed props are marked as library colliders');
assert.match(app, /worldData\.camColliders \|\| cols/, 'the footprint test reads the filtered list');
assert.match(app, /restingDistance\(innerWidth\)/, 'the hub resting distance comes from the viewport');

/* 7. and no imported prop spot may sit near the spawn, where a collider would pin the camera again */
const cities = read('cities.js');
assert.ok(!/\[0, -15\]/.test(cities), 'the lamp spot that filled the frame is gone');
assert.match(cities, /const SPAWN = \{ x: 0, z: -16\.6 \}/, 'the spawn clearance rule is stated in the hub spot list');
