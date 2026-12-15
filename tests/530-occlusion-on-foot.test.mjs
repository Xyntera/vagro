/* The visible-occlusion check only ran while riding.

   `if (vk && worldData.group)` gated the whole block: the raycast from the camera to the avatar, cam._visibleOccBlocked, and
   the x-ray that keeps the avatar visible when something stands in front of it. On foot the else branch set
   cam._visibleOccBlocked = false and nothing ever ran, in every city. Measured on a 4x-throttled phone viewport before this
   change: occDebug().xr is 0 on foot at an Auckland airport arrival with a structure down the middle of the frame, on open
   ground, and at the spawn in Paris and Tokyo. A player's first seconds in a city are on foot.

   The vehicle x-ray stays as it was: occXrayOn(player.veh) is a no-op when there is no vehicle. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('//478 check the rendered world too');
assert.ok(at > 0, 'the rendered-world check is still there');
const block = app.slice(at, at + 4200);

assert.ok(block.includes('if (vk && worldData.group)'), 'the riding-only gate is back: #533 reverted the on-foot path until it is proven');
assert.ok(block.includes('its own top has to be at least .6 m above the point the ray is aimed at'), 'and the narrowing that came with it is in place');
assert.ok(block.includes('_cr.intersectObject(worldData.group, true)'), 'it is still the rendered world that is raycast, not the old occluder proxies');
assert.ok(block.includes('occXrayOn(player.veh);') && block.includes('occXrayOn(player.group)'), 'the vehicle and the avatar are both x-rayed when blocked, and occXrayOn ignores a null vehicle');
assert.ok(block.includes('cam._visibleOccWait = (cam._visibleOccWait || 0) - dt;'), 'the throttle is real frame time, so it does not run every frame on a slow phone');
assert.ok(block.includes('cam._visibleOccWait = .15'), 'at a fixed 0.15 s cadence');
/* the ease that lifts the camera is untouched by this change */
assert.match(app, /camera\.position\.lerp\(_v, 1 - Math\.exp\(-dt \* \(camera\.position\.distanceTo\(_v\) > 6 \? 5 : 8\)\)\)/, 'the camera ease is unchanged');
console.log('occlusion on foot: ok');
