/* #312 incident 4: the chip's "is the body in frame" guard projected world y=0, sea level. A player flying, on a hilltop
   or on a roof had their chip dropped while plainly visible. The guard has to use the ground under the avatar, and both
   call sites have to pass it. This fails on the build that shipped with the sea-level projection. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.ok(app.includes('_v2.set(x, Number.isFinite(baseY) ? baseY : 0, z).project(camera);'), 'the feet project at the given base height');
assert.ok(!app.includes('_v2.set(x,0,z).project(camera)'), 'sea level is not the feet');
assert.ok(app.includes('function placeNameTag(tag,x,y,z,occupied,baseY)'), 'the base height is a parameter');
/* both call sites pass the avatar's own group height */
const calls = [...app.matchAll(/placeNameTag\((?:player\.nameTag|R\.tag)[^;]*?,occupied,([^)]+)\);/g)].map(m => m[1]);
assert.equal(calls.length, 2, 'both the local player and the remotes call it');
for (const c of calls) assert.match(c, /group\.position\.y/, `each call passes the avatar base, got ${c}`);
console.log('chip feet: ok');
