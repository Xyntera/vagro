/* #405 the vm test in 405-frame-null-world.test.mjs proves the frame body survives a null world, but its callees are Proxy
   stubs that return themselves and never throw - so a worldData read reintroduced INSIDE updateRemotes, drawExploreMap or
   localMap.tick would pass it. Those are exactly the callees the fix also had to make null-tolerant. This test runs the real
   updateRemotes against a real null world, with a real remote in the roster so the loop body actually executes, and the real
   drawExploreMap with no world. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { drawExploreMap } from '../public/localmap.js';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* ---- updateRemotes, the real function, against worldData = null ---- */
const start = app.indexOf('function updateRemotes(dt) {');
assert.ok(start > 0, 'updateRemotes was found');
let depth = 0, end = -1;
for (let i = app.indexOf('{', start); i < app.length; i++) {
  if (app[i] === '{') depth++;
  else if (app[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
}
const body = app.slice(start, end);
assert.ok(body.length > 500, 'the whole function was extracted');

/* a real remote in the roster, so the loop body runs and a worldData read inside it would throw */
const remote = { group: { position: { x: 0, y: 0, z: 0, set() {} }, rotation: { y: 0 } }, tx: 40, tz: 40, vkind: false, dir: 0, run: false };
const sandbox = {
  worldData: null,
  worldSnapshotStale: false,
  remotes: new Map([['r1', remote]]),
  animateAvatar() { throw new Error('must not animate without a world'); },
  syncVehicle() { throw new Error('must not sync a vehicle without a world'); },
  Math, Number, Array, Object, JSON, console, String, Boolean, Error, isNaN, parseInt, parseFloat,
};
const ctx = vm.createContext(sandbox);
let threw = null;
try {
  vm.runInContext('(function(){ ' + body + '; return updateRemotes; })()(0.016)', ctx, { timeout: 2000 });
} catch (e) { threw = e; }
assert.equal(threw, null, 'updateRemotes must return without a world instead of reading it: ' + (threw && threw.message));
assert.deepEqual([remote.group.position.x, remote.group.position.z], [0, 0], 'and it must not move the remote it cannot stand on');

/* ---- drawExploreMap with no world ---- */
assert.doesNotThrow(() => drawExploreMap(null, null, null), 'drawExploreMap with nothing at all');
assert.doesNotThrow(() => drawExploreMap({ getContext: () => { throw new Error('must not draw without a world'); } }, null, { x: 0, z: 0 }),
  'drawExploreMap with a canvas but no world must return before touching the context');
