/* The wiring has to hold three things that no unit test of the loader can see: the city actually hands over the spots it
   chose, every place a world is created mounts the art, and nothing about the art can reach the player as an error. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');

/* the city records the spots that survived its own clearance checks, rather than the loader inventing positions */
assert.ok(/_librarySpots = \[\];/.test(cities), 'the city collects the spots it cleared');
assert.ok(/_librarySpots\.push\(\{ x, z, kind: .bench./.test(cities), 'a bench spot is recorded with its position and yaw');
assert.ok(/globalThis\.__vagroLibrarySpots = _librarySpots/.test(cities), 'and published on globalThis, because the world that comes back from the dusk grade is not the object the builder returns');

/* both places a world is created mount the library: the first world and a travelled one */
const mounts = app.match(/mountLibraryArt\(worldData, (state\.city|id)\);/g) || [];
assert.equal(mounts.length, 2, 'both world assignments mount the library, got ' + mounts.length);

/* the art is optional: every failure inside the mount is swallowed and recorded, never thrown at the player */
const fnAt = app.indexOf('async function mountLibraryArt(');
assert.ok(fnAt > 0, 'the mount exists');
const fnEnd = app.indexOf('\nfunction loop(t) {', fnAt);
const fn = app.slice(fnAt, fnEnd > fnAt ? fnEnd : fnAt + 9000);
assert.ok(/try \{/.test(fn) && /catch \(e\) \{ window\.__libError/.test(fn), 'a failure is caught and recorded, not thrown');
assert.ok(/globalThis\.__vagroLibrarySpots/.test(fn), 'the mount reads the spots the city published rather than inventing positions');
assert.ok(/if \(gen !== _libGen\) return;/.test(fn), 'a load that finishes after the player travelled is dropped, not placed in the wrong city');
assert.ok(/const parent = _libRoot = new Group\(\);/.test(fn), 'the art goes into one root group so it can be removed as a unit (#433)');
assert.ok(/propCollider\(world, o, pl\)/.test(fn), 'a placed prop registers a collider so a player cannot walk through it (#496: through the one helper both halves of the mount call)');
assert.ok(/^function propCollider\(world, o, pl\) \{/m.test(app), 'and that helper is where a prop collider is created');
assert.ok(/scene\.add\(parent\)/.test(fn), 'and that group is added to the scene once');
assert.ok(/clearLibraryArt\(\);/.test(fn), 'every mount clears the previous city\'s art first');
assert.ok(/function clearLibraryArt\(\)/.test(app), 'the clear removes the group and disposes geometry once and texture once');
assert.ok(/for \(const t of textures\) t\.dispose\(\)/.test(app), 'shared pack textures are disposed once, not once per prop');
assert.ok(/groundAt \? groundAt\(pl\.x, pl\.z\) : 0/.test(fn), 'models sit on the ground rather than at y=0');
assert.ok(/clone\(true\)/.test(fn), 'each placement clones the loaded model instead of moving the shared one');
assert.ok(/flattenToCity\(o, LIBRARY_TINT, m.record\)/.test(fn), 'each placed model is flattened and tinted into the city material model');
assert.ok(/const LIBRARY_TINT = '#ffb066'/.test(app), 'the tint is the measured one, with its reasoning in ops/LIBRARY-TINT.md');
assert.ok(/TINT_EXEMPT_CATEGORIES/.test(app), 'vehicles are exempt as a category in the data, not a special case');
assert.ok(/new MeshBasicMaterial\(\{ map: m\.map \|\| null/.test(app), 'flattening keeps the texture as the colour source and drops the lit model');
assert.ok(/if \(useTint && !m\.map\) flat\.color\.multiply\(useTint\)/.test(app), 'the palette multiplies only materials with no texture: on a textured record every transform lost brightness or contrast (ops/LIBRARY-TINT.md)');
assert.ok(/maxTrianglesPerCity/.test(fn), 'the placement respects the manifest budget');
assert.ok(/loadRest\(\{ slice: \[\], rest: bgPool \}, loadModel/.test(fn), 'the background half is fetched once the slice is placed');
assert.ok(/planCityArt\(city, spots, plan, budget, view\)/.test(fn), 'the spot contract is the module in assets/spots.js, not a seam inside app.js, and it is handed the spawn camera so the frame rule can run');

assert.ok(/propSpots\.shift\(\)/.test(fn), 'and it fills the prop spots the slice left empty, one per model');
assert.ok(/\.catch\(e => \{/.test(fn), 'a dead background fetch stays silent to the player, and now leaves a trace for a rig (#449)');
