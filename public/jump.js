/* #1710 ON-FOOT VERTICAL TRAVERSAL: the half of the jump that never existed.

   The gesture ships ("Drag the pad. Push to run, swipe up to jump."), and so does the animation - a jump request calls sendEmote('jump')
   and the rig plays a hop. What was missing is the traversal: the client has no gravity, no vertical velocity and no grounded state
   on foot, so the hop is a picture of a jump with nothing under it. Flight has its own vertical axis (Space to climb, X to descend)
   and keeps it; this is only for a player on their own feet.

   Everything here is a pure function so the arc can be measured without a browser. The integration into the player step is one call,
   and it is inert on flat ground: with vy = 0 and alt = 0 it returns alt = 0 and grounded = true, which is exactly what the shipped
   step does - that is the property the regression pair (R1) rests on. */

/* metres and seconds. The arc: impulse 6.2 m/s against 18 m/s^2 peaks at about 1.07 m after 0.34 s, and a full jump is about 0.7 s
   from leaving the ground to landing. A step onto a 1 m ledge is therefore a jump, and a 1.5 m ledge is not - the chapter's second
   collectible sits on a ledge one jump high, and the third needs the height from the first. */
const JUMP = { gravity: 18, impulse: 6.2, maxFall: 16, groundEps: 0.02 };

/* one step of the fall. `alt` is height above the ground under the player, so a negative result means the player is inside the
   ground and is snapped to it - never left below it, which is how a body ends up under the world. */
function stepAir(state, dt) {
  const s = state || {};
  const step = Number(dt) > 0 && Number(dt) < 1 ? Number(dt) : 0;
  const was = Number(s.alt) || 0;
  let vy = Number(s.vy) || 0;
  if (step === 0) return { alt: Math.max(0, was), vy, grounded: was <= JUMP.groundEps && vy <= 0 };
  vy = Math.max(-JUMP.maxFall, vy - JUMP.gravity * step);
  const alt = was + vy * step;
  if (alt <= JUMP.groundEps && vy <= 0) return { alt: 0, vy: 0, grounded: true };
  return { alt, vy, grounded: false };
}

/* the impulse, only from the ground: a jump in mid-air is not a double jump, and a jump while swimming or driving is not this
   mechanic at all - the caller decides that, and this refuses rather than silently doing nothing. */
function jumpFrom(grounded) { return grounded ? JUMP.impulse : 0; }

/* how high this jump gets, for the chapter's geometry to be built against rather than guessed */
function peakHeight() { return (JUMP.impulse * JUMP.impulse) / (2 * JUMP.gravity); }
function airTime() { return (2 * JUMP.impulse) / JUMP.gravity; }

module.exports = { JUMP, stepAir, jumpFrom, peakHeight, airTime };
