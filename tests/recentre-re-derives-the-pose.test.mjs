/* #1583j He reported: centre camera says "centred", the view stays half underground, and only reloading /play fixes it. State
   that survives the action and is cleared by a fresh load is latched state, so centre must re-derive the pose rather than nudge
   yaw and let the eased position catch up. This pins the three things that make that true: pitch is reset to the city's resting
   framing, the occlusion latch is cleared, and the camera is placed on the pose in the same frame instead of easing into it.
   Structural, not behavioural - the behavioural check is a rig that drags the camera into geometry and then centres. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const at = app.indexOf('function recenterView(){');
assert.ok(at > 0, 'recentre exists');
const body = app.slice(at, app.indexOf('\n}', at));

assert.match(body, /cam\.pitch = restingPitch\(\)/, 'centre resets the pitch to the city resting framing');
assert.match(body, /cam\._occ = 0/, 'centre clears the occlusion latch');
assert.match(body, /camera\.position\.set\(/, 'centre places the camera on the pose now, not by easing');
assert.match(body, /groundY/, 'and it keeps the camera above the terrain in the same step');
assert.match(app, /function restingPitch\(\)/, 'the resting framing has one definition');
console.log('recentre re-derives the pose: ok');
