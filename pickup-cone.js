/* #301 which item spots a player can actually see in their first frame.
   The old test was a world-space cone (|dx| <= 0.6*|dz|), which is a guess at the view, not the view: a spot 19 m ahead
   and 9.6 m to the side passed it and landed at 462 px on a 390 px screen. This is the pinhole projection of the real
   first frame, measured on the live build: camera 9.9 m behind the spawn at 3.4 m up, looking down -z, 55 degree vertical
   field of view, 390x844 phone aspect. Every constant here was read off a measurement, and the test pins the four hub
   spots that produced it. */
'use strict';
const CAM_BACK = 9.9;          // metres the first-frame camera sits behind the spawn
const TAN_HALF_H = 0.2406;     // tan(hfov/2) = tan(55/2 deg) * (390/844)
const MARGIN = 0.92;           // keep spots inside the frame edge, not on it
const MIN_FORWARD = 3;         // closer than this is under the camera, not ahead of it

/* normalised device x of a spot in the first frame; Infinity when it is behind the camera */
function frameNdc(x, z, spawn) {
  const forward = (spawn[1] + CAM_BACK) - z;
  if (!(forward >= MIN_FORWARD)) return Infinity;
  return (x - spawn[0]) / (forward * TAN_HALF_H);
}
function inFirstFrame(x, z, spawn) {
  if (!(z <= spawn[1] - 1)) return false;   /* behind the player is not something to walk toward, however visible it is */
  return Math.abs(frameNdc(x, z, spawn)) <= MARGIN;
}
/* a spot's rank: visible ones first, then by how near the middle of the frame they are */
function frameScore(x, z, spawn, distance) {
  const n = frameNdc(x, z, spawn);
  return inFirstFrame(x, z, spawn) ? [0, Math.abs(n), distance] : [1, Number.isFinite(n) ? Math.abs(n) : 1e6, distance];
}
module.exports = { frameNdc, inFirstFrame, frameScore, CAM_BACK, TAN_HALF_H, MARGIN, MIN_FORWARD };
