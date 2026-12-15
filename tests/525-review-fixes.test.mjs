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
/* The property, evaluated from the expression that is actually in app.js - not from a copy of it written here, which would
   agree with itself whatever the app said. Sweep the total time against the number of sub-steps: a frame-rate independent
   ease lands on the same value for every split of the same total. */
const expr = /\(reducedMotion\(\) \? 1 : 1 - Math\.exp\(-dt \* 8\)\)/.exec(app);
assert.ok(expr, 'the easing expression is the exp form in app.js');
const ease = new Function('dt', 'reducedMotion', 'return ' + expr[0].replace(/reducedMotion\(\)/g, 'reducedMotion'));
/* one elapsed time, split 1, 2, 4 and 8 ways: the same total must land in the same place. Different totals are supposed to
   differ, so the spread is measured per total, not across them. */
const spreadFor = f => { let worst = 0;
  for (const T of [.05, .125, .25, .5]) { const out = []; for (const n of [1, 2, 4, 8]) { let v = 1; for (let i = 0; i < n; i++) v += (2.1 - v) * f(T / n); out.push(v); } worst = Math.max(worst, Math.max(...out) - Math.min(...out)); }
  return worst; };
const spread = spreadFor(dt => ease(dt, false));
assert.ok(spread < .005, `every split of the same elapsed time lands in the same place (worst spread ${spread.toFixed(4)} over 16 cases)`);
const cSpread = spreadFor(dt => Math.min(1, dt * 8));
assert.ok(cSpread > .1, `the clamp it replaced does not (worst spread ${cSpread.toFixed(3)}), so this test can fail on a frame-dependent form`);
/* reduced motion snaps in one frame, and that branch has to stay in front: reordering it hands those users the 400 ms pull-back */
assert.equal(ease(.004, true), 1, 'under reduced motion one frame reaches the multiplier outright');
assert.equal(1 + (2.1 - 1) * ease(.004, true), 2.1, 'so the pull-back is not animated for them');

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
