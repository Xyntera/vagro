/* #390 the join card's camera collapsed onto the player: camGuard, the guard that keeps the camera out of colliders,
   fired on 35 of 36 frames while the card was up and walked the camera from the spawn framing onto the avatar's head,
   because the pre-reveal player position sits inside a collider's margin. At play it never fired (0 of 9 frames) and the
   camera sat at 9.93 m. The guard's premise does not hold before the reveal, so it does not run there.
   This test fails on the build that shipped, where camGuard runs in every stage. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const start = app.indexOf('function camGuard() {');
const body = app.slice(start, start + 1200);
assert.ok(start > 0 && body.length > 200, 'the guard is the thing under test');

/* the guard stands down while the card is up, before it reads anything */
assert.ok(/function camGuard\(\) \{\s*\/\*[\s\S]*?\*\/\s*if \(state\.stage === 'onboard'\) return;/.test(body),
  'the guard returns before it can move the camera while the card is up');
/* and it still does its job everywhere else */
assert.ok(body.includes('if (!camPointBlocked(p.x, p.y, p.z)) return;'), 'the blocked check is unchanged');
assert.ok(body.includes('camera.position.set(t.x + (p.x - t.x) * .15'), 'and the pull-in still has its floor');
/* the reveal placement is untouched, so the tap still puts the camera where it belongs */
assert.ok(app.includes('camera.position.set(cam.target.x - Math.sin(cam.yaw) * cp * cam.dist'), 'the reveal placement is unchanged');
console.log('camera guard stands down during onboarding: ok');
