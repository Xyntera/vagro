/* The arrival pose put the camera inside the airport, in every city.

   The airport is a 40 x 34 box (AIRPORT_HALF { x: 20, z: 17 }) centred at (ax2, az2). The arrival point was
   [ax2, az2 + 8] with yaw = PI - 8 m out from the centre, facing the terminal - so the camera, which rests ~8.85 m behind
   the player, sat at az2 + 16.85, i.e. 0.15 m INSIDE the footprint on a phone and further in on a wider field of view.
   Measured on an arrival into Auckland: the darkest pixel in the middle of the frame was a merged #2e3238 airport mesh
   6.54 m from the lens, and the engine's own line-of-sight check reported a clear path because the obstruction sits beside
   the line to the avatar.

   Now the player faces the city centre and stands far enough out that the camera - which rests behind them, over the
   airfield - is clear of the footprint; and the plane is parked 4 m in front of the arrival point so it stays offered. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = cities.indexOf('airport = { x: ax2, z: az2, arrive:');
assert.ok(at > 0, 'the arrival pose is still derived in one place');
const pose = cities.slice(at - 700, at + 220);
assert.ok(pose.includes('const dxc = -ax2, dzc = -az2'), 'the bearing is toward the city centre, not the terminal');
assert.ok(pose.includes('yaw: Math.atan2(ux, uz)'), 'and the player faces along it');
assert.ok(pose.includes('const edge = Math.min('), 'the footprint edge is computed along that bearing, not assumed to be the z face');
assert.ok(pose.includes('const out = edge + 10;'), 'the player stands 10 m clear of the edge, so the camera behind them is outside');
assert.ok(!pose.includes('yaw: Math.PI'), 'the old facing-the-terminal pose is gone');

/* the plane has to stay reachable from the new arrival point: 4 m, inside the 4.6 m offer radius */
assert.ok(app.includes('const _plane = ap.arrive ? [_ux * (_al - 4), _uz * (_al - 4), Math.atan2(_ux, _uz)]'), 'the plane parks 4 m in front of the arrival point along the same bearing');
assert.ok(!app.includes("[['plane', 0, 7.5, Math.PI / 2]"), 'not on the apron at 7.5 m any more');

/* the offer radius itself is untouched - the spot moved, not the radius */
assert.ok(app.includes('Math.hypot(p.bx - player.x, p.bz - player.z) >= 4.6'), 'the 4.6 m walk-away is unchanged');
console.log('arrival pose: ok');
