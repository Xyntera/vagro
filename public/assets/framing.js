/* #445 the frame, as two numbers instead of a constant.

   Main, 4:07pm: the resting distance should scale with the viewport so the avatar reads as a figure standing in a city on a
   desktop and is still close enough to see on a phone, and placement should reject anything that fills the frame at its
   distance rather than flag it for review later.

   Both are one projection. An object h tall at distance d covers h / (d * 2tan(fov/2)) of the frame height, and because the
   vertical field of view is fixed that fraction does not depend on the viewport width - which is what makes it computable
   where the spots are planned, with no renderer and no screenshot.

   One target fraction, not a curve. Main, 4:38pm: scaling by viewport width was solving a problem that does not exist,
   because the vertical field of view is fixed - at the same distance a phone and a desktop already show the avatar at the same
   fraction of frame height, so a per-width target only made the phone avatar bigger and let the tower crowd him. The solve
   stays (a target fraction and the field of view decide the distance, so a future fov change carries the distance with it);
   the target is one number, 0.19 of frame height, which at fov 55 and a 1.75 m avatar is 8.85 m on every screen. */

export const AVATAR_H = 1.75;
export const TARGET_AVATAR_FRACTION = 0.19;
export const MAX_FRAME_FRACTION = 0.40;

const tanHalf = fovDeg => Math.tan((fovDeg || 55) * Math.PI / 360);

/* The second half of the same question - what a placed object is allowed to do to the player's view.

   Main, 4:19pm: the camera's 4.2 m at the hub was a clamp, not a setting, and the clamp was the imported streetlight's own
   collider sitting inside the camera arm. That is not a spawn bug: every streetlight, hydrant, dumpster and fence we place
   carries a collider, so a player walking past one gets the camera yanked in, which on a phone reads as the game flinching.

   The decision: a library prop never moves the camera. The footprint test exists to stop the camera entering a wall, and its
   floor is 3.4 m; a prop's footprint is 0.25 to 1.6 m, so any prop inside the arm pulls the camera to that floor. A knee-high
   hydrant, a bench or a lamp post is furniture the camera passes over and through, and a prop that genuinely blocks the view
   is already handled by the occlusion x-ray. A library BUILDING would be a wall and would need its own rule; none is placed
   yet, so that decision is left open rather than guessed at here. */
export const LIBRARY_PROPS_MOVE_CAMERA = false;

/* the collider list the camera's footprint test is allowed to see */
export function cameraColliders(cols) {
  const list = Array.isArray(cols) ? cols : [];
  if (LIBRARY_PROPS_MOVE_CAMERA) return list.slice();
  return list.filter(c => !(c && c.lib));
}

/* the share of frame height an object of this height covers at this distance */
export function frameFraction(height, distance, fovDeg = 55) {
  if (!(height > 0) || !(distance > 0)) return 0;
  return (height / distance) / (2 * tanHalf(fovDeg));
}

/* how much of frame height the avatar covers when the camera rests at this distance */
export function avatarFraction(distance, fovDeg = 55) {
  return frameFraction(AVATAR_H, distance, fovDeg);
}

/* the resting distance that puts the avatar at the target fraction - one distance for every viewport */
export function restingDistance(fovDeg = 55) {
  return restingDistanceInfo(fovDeg).distance;
}

/* The same solve, but it says when the clamp absorbed the answer. Main, 5:12pm: a clamp that silently absorbs a field-of-view
   change hides the fact that the avatar has stopped being the target fraction. A caller that wants the number uses
   restingDistance; a caller that wants to know whether the framing is still the one it asked for reads this. */
export function restingDistanceInfo(fovDeg = 55) {
  const want = AVATAR_H / (TARGET_AVATAR_FRACTION * 2 * tanHalf(fovDeg));
  const distance = Math.max(4.5, Math.min(15, +want.toFixed(2)));
  return { distance, wanted: +want.toFixed(2), clamped: Math.abs(distance - want) > .005, fraction: +avatarFraction(distance, fovDeg).toFixed(3), target: TARGET_AVATAR_FRACTION };
}
