/* The stick caps the throw, not the heading.

   Issue #238: "On a long joystick drag, clamping the two axes separately changes the steering angle after the thumb
   passes the rim. A drag twice as far sideways as forwards can become a 45-degree turn."

   That is exactly what the old shapeStick did: it clamped x and y to +-1 on their own and then normalised the pair, so
   once both axes had hit the rim every long drag became a 45-degree turn regardless of where the thumb was. The vector is
   scaled as one thing now - length capped at the rim, direction the finger's own - and inside the rim the arithmetic is
   unchanged, so the curve a player already knows does not move. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shapeStick, JOY_RADIUS_PX, JOY_DEAD_PX, JOY_EXPO } from '../public/touch-feel.js';

const R = JOY_RADIUS_PX;
const deg = r => r * 180 / Math.PI;

/* 1. the case in the issue, on the numbers in the issue: twice as far sideways as forwards, well past the rim */
const drag = shapeStick(2 * R, R);
assert.ok(Math.abs(deg(Math.atan2(drag.y, drag.x)) - deg(Math.atan2(1, 2))) < 1e-9,
  'a 2:1 drag past the rim keeps the 2:1 heading, got ' + deg(Math.atan2(drag.y, drag.x)).toFixed(2) + ' degrees');
assert.ok(Math.abs(deg(Math.atan2(drag.y, drag.x)) - 45) > 1, 'and it is not the 45-degree turn the old clamp produced');
assert.equal(drag.mag, 1, 'past the rim the throw is full and no more');

/* 2. every direction keeps its heading at every distance from the dead zone out to ten rims */
let checked = 0;
for (let i = 0; i < 24; i++) {
  const a = (i / 24) * Math.PI * 2;
  for (const d of [JOY_DEAD_PX + 0.5, R * 0.5, R, R * 1.4, R * 2.5, R * 10]) {
    const dx = Math.cos(a) * d, dy = Math.sin(a) * d;
    const s = shapeStick(dx, dy);
    if (!s.mag) continue;
    const want = Math.atan2(dy, dx), got = Math.atan2(s.y, s.x);
    assert.ok(Math.abs(Math.atan2(Math.sin(got - want), Math.cos(got - want))) < 1e-9,
      'heading kept at ' + deg(a).toFixed(0) + ' degrees, ' + d.toFixed(1) + 'px out: wanted ' + deg(want).toFixed(2) + ', got ' + deg(got).toFixed(2));
    assert.ok(s.mag <= 1 + 1e-12, 'the throw never exceeds full walk, got ' + s.mag);
    assert.ok(Math.hypot(s.x, s.y) <= 1 + 1e-12, 'and neither does the pair');
    checked++;
  }
}
assert.ok(checked > 100, 'the sweep covered the stick, got ' + checked + ' samples');

/* 3. inside the rim nothing moved: the same numbers the old formula gave, so a player's existing feel is untouched */
const before = (dxPx, dyPx) => { /* the previous implementation, kept here only as the reference this change must match */
  const c = v => v < -1 ? -1 : v > 1 ? 1 : v;
  const nx = c(dxPx / R), ny = c(dyPx / R);
  const mag = Math.hypot(nx, ny);
  const dead = JOY_DEAD_PX / R;
  if (!(mag > dead)) return { x: 0, y: 0, mag: 0 };
  const t = Math.min(1, (mag - dead) / (1 - dead));
  const shaped = Math.pow(t, JOY_EXPO);
  const s = shaped / mag;
  return { x: nx * s, y: ny * s, mag: shaped };
};
let inside = 0;
for (let dx = -R; dx <= R; dx += 3) for (let dy = -R; dy <= R; dy += 3) {
  if (Math.hypot(dx, dy) > R) continue;
  const a = before(dx, dy), b = shapeStick(dx, dy);
  assert.ok(Math.abs(a.x - b.x) < 1e-12 && Math.abs(a.y - b.y) < 1e-12 && Math.abs(a.mag - b.mag) < 1e-12,
    'inside the rim the curve is unchanged at ' + dx + ',' + dy + ': ' + JSON.stringify(a) + ' vs ' + JSON.stringify(b));
  inside++;
}
assert.ok(inside > 500, 'the identity sweep covered the inside of the rim, got ' + inside + ' samples');

/* 4. the dead zone and the cardinal directions are where they were */
assert.equal(shapeStick(JOY_DEAD_PX - 1, 0).mag, 0, 'inside the dead zone is still nothing');
assert.equal(shapeStick(9, 9).mag, 0, 'a short diagonal still does not sneak past the dead zone');
assert.ok(shapeStick(12, 12).mag > 0, 'and just past it does');
assert.ok(Math.abs(shapeStick(10 * R, 0).x - 1) < 1e-12 && Math.abs(shapeStick(10 * R, 0).y) < 1e-12, 'straight out sideways is still (1,0)');
assert.ok(Math.abs(shapeStick(0, -10 * R).y + 1) < 1e-12, 'straight out forwards is still (0,-1)');
assert.equal(shapeStick(0, 0).mag, 0, 'a finger exactly on the origin is nothing');

/* 5. the wiring: the pad still reads this function, so the fix reaches the thumb */
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /const shaped = shapeStick\(e\.clientX - joy\.x0, e\.clientY - joy\.y0\);/, 'the pad shapes the finger offset with this function');
assert.match(app, /joyKnob\.style\.transform = 'translate\(' \+ shaped\.x \* 30 \+ 'px,' \+ shaped\.y \* 30 \+ 'px\)'/, 'and the knob follows the shaped value, so the visible stick agrees with the movement');
