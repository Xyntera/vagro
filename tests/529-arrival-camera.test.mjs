/* The first frame a player sees in a new city had a structure down the middle of the shot.

   Measured on a 4x-throttled phone viewport arriving into Auckland, sampling every frame from the moment the arrival
   starts: the camera TARGET snaps to the player immediately (50, -39.5), but the camera POSITION eases in at the 5/s rate
   in updateCamera because after a crossing it starts about 20 m away in the corridor -
   frame 8: (38, 2.6, -20.7) -> frame 9: (46.6, 2.3, -27.9) -> frame 10: (49.5, 2.2, -30.3) -> frame 11: (49.9, 2.2, -30.6).
   The sweep on the way in is where the geometry gets in front of the avatar. loadCityBody's tail already snaps the camera
   position to the resting pose; the arrival paths set the target and did not.

   The fix snaps the camera position in the same step that sets the target, in both paths that leave a crossing. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const SNAP = "{ const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch); camera.position.set(cam.target.x - Math.sin(cam.yaw) * cp * cam.dist, cam.target.y + sp * cam.dist, cam.target.z - Math.cos(cam.yaw) * cp * cam.dist); camera.lookAt(cam.target); }";

for (const [name, anchor] of [['arriveTransit', '  cam.target.set(player.x, worldData.groundY(player.x, player.z) + 1.55, player.z);\n'], ['abortTransit', '  cam.target.set(ax, 1.5, az);\n']]) {
  const at = app.indexOf(name === 'arriveTransit' ? 'async function arriveTransit() {' : 'async function abortTransit() {');
  assert.ok(at > 0, `${name} is still there`);
  /* #1397 the window was 2,600 characters from the function's first line, and #1397's failure branch pushed the camera snap
     past it - a false fail, which the gate caught, but the same shape as the windows that false-pass. Brace-match the body
     so the test reads the function and not a guess at its length. */
  const open = app.indexOf('{', at);
  let depth = 0, i = open;
  for (; i < app.length; i++) {
    if (app[i] === '{') depth++;
    else if (app[i] === '}') { depth--; if (!depth) break; }
  }
  const body = app.slice(open, i + 1);
  assert.ok(body.includes(anchor.trim()), `${name} still sets the camera target`);
  assert.ok(body.includes(SNAP), `${name} snaps the camera position to that target in the same step`);
  assert.ok(body.indexOf(anchor.trim()) < body.indexOf(SNAP), 'and after the target, so it uses the new one');
}
/* the same expression the tail uses, so the resting pose cannot differ between a load and an arrival */
assert.ok(app.includes("camera.position.set(cam.target.x - Math.sin(cam.yaw) * cp * cam.dist, cam.target.y + sp * cam.dist, cam.target.z - Math.cos(cam.yaw) * cp * cam.dist); camera.lookAt(cam.target);"), 'the resting pose is the one loadCityBody writes');
/* and the ease it bypasses is still there for normal play */
assert.match(app, /camera\.position\.lerp\(_v, 1 - Math\.exp\(-dt \* \(camera\.position\.distanceTo\(_v\) > 6 \? 5 : 8\)\)\)/, 'updateCamera still eases the position during play');
console.log('arrival camera: ok');
