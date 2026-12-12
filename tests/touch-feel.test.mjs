// #172 stick dead zone, Run arming, and the jump buffer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  shapeStick, stepRunHold, jumpDecision, jumpFromClick, jumpHopActive,
  JOY_RADIUS_PX, JOY_DEAD_PX, RUN_ARM_MS, RUN_SLOP_PX, JUMP_BUFFER_MS, JUMP_HOP_MS,
} from '../public/touch-feel.js';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('stick ignores a resting thumb and reaches full walk at the same throw', () => {
  for (const px of [0, 4, 6, 8, 12, JOY_DEAD_PX]) {
    const s = shapeStick(px, 0);
    assert.equal(s.mag, 0, px + 'px is inside the dead zone');
    assert.equal(s.x, 0);
    assert.equal(s.y, 0);
  }
  const edge = shapeStick(JOY_DEAD_PX + 1, 0);
  assert.ok(edge.mag > 0 && edge.mag < 0.2, 'just outside the dead zone starts gently, got ' + edge.mag);
  const full = shapeStick(JOY_RADIUS_PX, 0);
  assert.ok(Math.abs(full.mag - 1) < 1e-9, 'full throw is full walk');
  assert.ok(Math.abs(full.x - 1) < 1e-9);
  const past = shapeStick(70, -80);
  assert.ok(Math.abs(past.mag - 1) < 1e-9, 'past the rim stays at full, no extra speed');
});

test('dragging past the joystick rim keeps the thumb heading at full speed', () => {
  for (const [dx, dy] of [[120, -60], [-36, 108], [-150, -50], [80, 24]]) {
    const stick = shapeStick(dx, dy);
    const length = Math.hypot(dx, dy);
    assert.equal(stick.mag, 1);
    assert.ok(Math.abs(stick.x - dx / length) < 1e-10);
    assert.ok(Math.abs(stick.y - dy / length) < 1e-10);
  }
});

test('stick curve is smooth, signed, and calmer than the old linear map', () => {
  let prev = 0;
  for (let px = JOY_DEAD_PX + 1; px <= JOY_RADIUS_PX; px++) {
    const s = shapeStick(px, 0);
    assert.ok(s.mag + 1e-9 >= prev, 'speed rises as the finger moves out, ' + px);
    assert.ok(s.x > 0 && Math.abs(s.y) < 1e-9);
    prev = s.mag;
  }
  const back = shapeStick(-20, 8);
  assert.ok(back.x < 0 && back.y > 0, 'axes keep the finger direction');
  // Old map was px/46 with movement from 6px. 8px used to creep; 24px was 24/46 of full walk.
  assert.equal(shapeStick(8, 0).mag, 0);
  const mid = shapeStick(24, 0).mag;
  assert.ok(mid < 24 / JOY_RADIUS_PX, 'lower half is calmer than the old linear stick, got ' + mid);
  assert.ok(mid > 0.3, 'lower half still walks, got ' + mid);
  // A diagonal inside the 13px radius does not sneak past the dead zone.
  assert.equal(shapeStick(9, 9).mag, 0);
  assert.ok(shapeStick(12, 12).mag > 0);
});

test('Run does not arm on a tap or a look-drag, and a real hold does', () => {
  const down = { t0: 1000, x0: 50, y0: 50, cancelled: false, armed: false };
  const tap = stepRunHold(down, { now: 1000 + 40, x: 50, y: 50, inside: true });
  assert.equal(tap.run, false, '40ms contact is not a hold');
  assert.equal(tap.hold.cancelled, false);
  const held = stepRunHold(tap.hold, { now: 1000 + RUN_ARM_MS, x: 52, y: 51, inside: true });
  assert.equal(held.run, true, 'a still hold arms at ' + RUN_ARM_MS + 'ms');
  assert.equal(held.hold.armed, true);
  const wobble = stepRunHold(held.hold, { now: 1000 + 200, x: 50 + 10, y: 50, inside: true });
  assert.equal(wobble.run, true, 'a small shift while held keeps running');
  const left = stepRunHold(wobble.hold, { now: 1000 + 220, x: 55, y: 50, inside: false });
  assert.equal(left.run, false, 'sliding off the button releases Run');
  assert.equal(left.hold.cancelled, true);
  const again = stepRunHold(left.hold, { now: 1000 + 400, x: 50, y: 50, inside: true });
  assert.equal(again.run, false, 'a cancelled press does not re-arm without a new touch');

  const drag = stepRunHold(down, { now: 1000 + 30, x: 50 + RUN_SLOP_PX + 1, y: 50, inside: true });
  assert.equal(drag.run, false);
  assert.equal(drag.hold.cancelled, true, 'a look-drag that starts on Run never arms');
  const later = stepRunHold(drag.hold, { now: 1000 + 400, x: 50, y: 50, inside: true });
  assert.equal(later.run, false);
});

test('a click jumps only when the pointer did not already start one', () => {
  assert.equal(jumpFromClick(true), false, 'the click after pointerdown must not jump again');
  assert.equal(jumpFromClick(false), true, 'Enter or Space is a click with no pointer');
  assert.match(app, /if \(!jumpFromClick\(pointerJump\)\)/, 'the Jump button keeps that keyboard path');
});

test('jump buffer keeps an early press and drops a late one', () => {
  assert.deepEqual(jumpDecision(0, 5000, true), { pressedAt: 0, fire: false });
  const waiting = jumpDecision(1000, 1000 + 80, false);
  assert.equal(waiting.fire, false);
  assert.equal(waiting.pressedAt, 1000, 'kept while the player is still moving');
  const made = jumpDecision(waiting.pressedAt, 1000 + 100, true);
  assert.equal(made.fire, true);
  assert.equal(made.pressedAt, 0);
  assert.equal(jumpDecision(1000, 1000 + JUMP_BUFFER_MS, true).fire, true, 'the buffer includes its last millisecond');
  const late = jumpDecision(1000, 1000 + JUMP_BUFFER_MS + 1, true);
  assert.equal(late.fire, false);
  assert.equal(late.pressedAt, 0, 'a press older than the buffer is dropped');
});

test('a jump that just started is not treated as over', () => {
  assert.equal(jumpHopActive(0, 100), false);
  assert.equal(jumpHopActive(1000, 1000 + JUMP_HOP_MS - 1), true);
  assert.equal(jumpHopActive(1000, 1000 + JUMP_HOP_MS), false);
});

test('the game uses the helpers, and the new Run style sits above the #41 marker', () => {
  assert.match(app, /import \{[^}]*shapeStick/, 'stick curve is wired');
  assert.match(app, /stepRunHold/, 'Run hold is wired');
  assert.match(app, /jumpDecision/, 'jump buffer is wired');
  assert.match(app, /jumpHopActive/, 'hop grace is wired');
  assert.match(app, /player\.moving = mag > \.001/, 'the old 0.12 stick gate no longer clips the curve');
  assert.doesNotMatch(app, /player\.moving = mag > \.12/);
  const i172 = css.indexOf('/* #172');
  const i41 = css.indexOf('/* #41');
  assert.ok(i172 > 0 && i41 > i172, 'new CSS is before the first #41 marker');
  const block = css.slice(i172, i41);
  assert.equal(block.includes('lk-badge'), false);
  assert.match(block, /prefers-reduced-motion/);
  assert.match(block, /#btn-run\[aria-pressed="true"\]/);
  assert.match(block, /#ff7a1f/);
});
