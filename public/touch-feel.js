// #172 phone controls. Pure helpers so the stick, Run hold, and jump buffer can be tested
// without a browser. Distances are CSS pixels. Times are milliseconds.

export const JOY_RADIUS_PX = 46; // full walk at this finger throw (same reach as before)
export const JOY_DEAD_PX = 13; // was an effective 6px, which walked on a resting thumb
export const JOY_EXPO = 0.7; // after the dead zone, speed rises faster than linear but still eases in
export const RUN_ARM_MS = 120; // a brush shorter than this never sprints
export const RUN_SLOP_PX = 18; // a look-drag that starts on Run is not a hold
export const JUMP_BUFFER_MS = 140; // press slightly early, jump when the player is stopped
export const JUMP_HOP_MS = 480; // the visible hop (avatar jump reaches the ground around 0.45s)

// Finger offset from the stick origin → movement axes in -1..1.
// Zero inside the dead zone. Full throw is 1. Diagonal throws do not exceed 1.
/* #238 the throw is capped, the heading is not. Clamping each axis on its own and then normalising turned a long drag
   into a different direction: dx=2R, dy=R came out as a 45-degree turn because both axes hit the rim and the 2:1 the
   finger was actually making was lost. The vector is scaled as one thing now - its length is capped at the rim, its
   direction is the finger's own - so past the rim the stick still points where the thumb points. Inside the rim the
   arithmetic is unchanged (nx*mag is dx/radius there), so the curve a player already knows does not move. */
export function shapeStick(dxPx, dyPx, radius = JOY_RADIUS_PX, deadPx = JOY_DEAD_PX, expo = JOY_EXPO) {
  const d = Math.hypot(dxPx, dyPx);
  if (!(d > 0)) return { x: 0, y: 0, mag: 0 };
  const nx = dxPx / d, ny = dyPx / d; /* the finger's own direction, unit length, untouched by the rim */
  const mag = Math.min(1, d / radius); /* throw, capped at the rim */
  const dead = deadPx / radius;
  if (!(mag > dead)) return { x: 0, y: 0, mag: 0 };
  const t = Math.min(1, (mag - dead) / (1 - dead));
  const shaped = Math.pow(t, expo);
  return { x: nx * shaped, y: ny * shaped, mag: shaped };
}

// THE RESTING PAD COMES BACK WHEN HE STOPS. It retires on the first real walk, which is right while he is walking, and
// it used to stay retired for the rest of the session: a player who stopped had nothing on screen where the control was,
// with a card telling him to pick something up. Two seconds of stillness brings it back - shorter than the walk card's six,
// because the pad is what he needs in his hand rather than what he needs to read, and long enough that the boundary between
// two strides cannot flicker it.
export const PAD_BACK_MS = 2000;
// Visible, or not, from the three facts the frame has: whether he has walked yet, whether he is moving now, and when he
// last stopped. Before the first walk it is the session's cue and it is up; while he walks it is gone; two seconds of
// stillness brings it back. One answer per frame, so the corner cannot disagree with itself.
export function padVisible(stoppedAt, now, moving, seenMove) {
  if (!seenMove) return true;
  if (moving || !stoppedAt) return false;
  return now - stoppedAt >= PAD_BACK_MS;
}

// One sample of a Run press. `hold` is the gesture (or null). `inside` is "finger still over the button".
// Run stays false until the finger has rested inside the button for RUN_ARM_MS without sliding past RUN_SLOP_PX.
// After it arms, leaving the button or sliding further releases it. A cancelled gesture stays cancelled.
export function stepRunHold(hold, sample) {
  if (!hold || hold.cancelled) return { hold: hold || null, run: false };
  const moved = Math.hypot(sample.x - hold.x0, sample.y - hold.y0);
  if (!hold.armed) {
    if (moved > RUN_SLOP_PX || !sample.inside) return { hold: { ...hold, cancelled: true }, run: false };
    if (sample.now - hold.t0 >= RUN_ARM_MS) return { hold: { ...hold, armed: true }, run: true };
    return { hold, run: false };
  }
  if (moved > RUN_SLOP_PX + 12 || !sample.inside) return { hold: { ...hold, cancelled: true, armed: false }, run: false };
  return { hold, run: true };
}

// A pointer press already started the hop on pointerdown. The click that follows must not
// start a second one. Enter or Space on the focused button sends a click with no pointer.
export function jumpFromClick(pointerAlreadyJumped) {
  return !pointerAlreadyJumped;
}

// Jump intent. While `canJump` is false the press is kept until JUMP_BUFFER_MS, then dropped.
// `pressedAt` of 0 means no press is waiting.
export function jumpDecision(pressedAt, now, canJump, bufferMs = JUMP_BUFFER_MS) {
  if (!pressedAt) return { pressedAt: 0, fire: false };
  if (now - pressedAt > bufferMs) return { pressedAt: 0, fire: false };
  if (!canJump) return { pressedAt, fire: false };
  return { pressedAt: 0, fire: true };
}

// True during the visible hop, so taking a step does not erase a jump that just started.
export function jumpHopActive(startedAt, now, hopMs = JUMP_HOP_MS) {
  return !!startedAt && now - startedAt < hopMs;
}
