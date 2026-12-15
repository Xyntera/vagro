/* The three findings from the reviewer's read of this morning's merges, each one a shape that can silently come back.

   1. cam._vm was the only ease in updateCamera written as a linear clamp. #521 handed updateCamera the real frame time, and
      Math.min(1, dt * 8) saturates at dt >= 0.125, so on a phone slow enough to drop under 8 fps the plane's x2.1 distance
      multiplier went from 1 to 2.1 in a single frame - a ten metre pull-back in one step, where the old clamped 0.05 kept it
      to 0.4 a frame. The exp form gives the same curve at any dt.
   2. The sticky parked offer named an object that could leave the world without a rider the client can see. stickyParked
      never checked the object was still in `parked`, so the button kept offering it while the player stood within 4.6 m of
      where it had been, and a tap mounted a stale object the server denied.
   3. The brand pill was written twice from the same 200-character ternary, and the early write did not re-sync the district
      tag, so between the two writes the tag held the old label beside a brand naming the new city and the hide-when-equal
      rule saw a mismatch. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* 1. the camera's distance multiplier eases by time, not by frame count */
const vmAt = app.indexOf('cam._vm = cam._vm == null ? 1 :');
assert.ok(vmAt > 0, 'the distance multiplier still eases');
const vmLine = app.slice(vmAt, vmAt + 400);
assert.match(vmLine, /1 - Math\.exp\(-dt \* 8\)/, 'eased with exp, so the same elapsed time gives the same value at any frame rate');
assert.ok(!/Math\.min\(1, dt \* \(reducedMotion\(\) \? 1e9 : 8\)\)/.test(vmLine), 'and no longer with the linear clamp that saturated at dt >= 0.125');
/* the exp form is what makes it frame-rate independent: two frames of half the length must land near one long frame */
const ease = dt => 1 - Math.exp(-dt * 8);
const oneBig = 1 + (2.1 - 1) * ease(.25);
let twoSmall = 1; for (let i = 0; i < 2; i++) twoSmall += (2.1 - twoSmall) * ease(.125);
assert.ok(Math.abs(oneBig - twoSmall) < .02, `a 0.25 s frame and two 0.125 s frames agree (${oneBig.toFixed(3)} vs ${twoSmall.toFixed(3)})`);
assert.ok(1 + (2.1 - 1) * Math.min(1, .25 * 8) === 2.1, 'the clamp it replaced reached the whole way in that one frame');

/* 2. the offer only names an object still in this world */
const spAt = app.indexOf('function stickyParked() {');
assert.ok(spAt > 0, 'stickyParked is still there');
const spBody = app.slice(spAt, app.indexOf('function markParked(', spAt));
assert.match(spBody, /if \(!parked\.includes\(p\)\) return null;/, 'an offer whose vehicle has left the world is dropped, not mounted');
assert.match(spBody, /Math\.hypot\(p\.bx - player\.x, p\.bz - player\.z\) >= 4\.6/, 'and the walk-away distance is still 4.6, the same number the draw radius uses');

/* 3. one brand expression, and the tag re-synced wherever the brand is written */
const ternaries = app.split("CITY_DEFS[id].name.split(' - ').pop()").length - 1;
assert.equal(ternaries, 1, 'the 200-character ternary exists once, in the helper');
assert.match(app, /function brandCityName\(id\) \{/, 'the helper is there');
assert.ok(app.includes("if (_b) _b.textContent = brandCityName(id); if (_b) syncDistrictTag();"), 'the early write re-syncs the district tag in the same step');
assert.ok(app.includes("$('brand-city').textContent = brandCityName(id); syncDistrictTag();"), 'and so does the tail');
console.log('review fixes: ok');
