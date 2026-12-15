/* #521 the camera lost the avatar on a phone that was struggling. Three separate causes, all measured live before this change:

   1. the follow inherits the physics dt clamp. app.js clamps dt at 0.05 s (20 fps) so a hitch cannot teleport the player,
      and the follow's `1 - Math.exp(-dt * 6)` was reading that clamped value - so at 10 fps it converged at 3/s instead of
      6/s and at 5 fps at 1.5/s. Steady-state gap behind a moving vehicle is speed over rate: measured 18.4 for the flyster
      against an intended 11.5 and 27.8 for the plane against 18.6 on a rig at 10-15 fps.
   2. nothing bounded how far the target could lag, and the camera's position and aim are both derived from the target
      (camera.position.set relative to cam.target, then lookAt(cam.target)), so a lagged target drags the whole rig.
   3. the crossing started with cam.target at y = 3 while an air crossing puts the aircraft at 18, and the arrival only
      restored the camera inside `if (g)` - so a missing airport record left the target in the corridor, hundreds of metres
      from the player, which is a camera orbiting another scene entirely. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* 1. the camera gets the real frame time; physics keeps its clamp */
assert.match(app, /const dtRaw = Math\.min\(\.25, \(t - lastT\) \/ 1000 \|\| \.016\), dt = Math\.min\(\.05, dtRaw\);/, 'two deltas, one clamped for physics and one bounded for the camera');
assert.match(app, /updateCamera\(dtRaw\);/, 'and the camera is updated with the unclamped one');
/* the only remaining updateCamera(dt) is the function's own parameter and the rig's step() hook, which takes the delta it is
   handed; the frame loop must not pass the clamped one */
const calls = app.split('\n').filter(l => /updateCamera\(dt\)/.test(l) && !/^function updateCamera/.test(l));
assert.equal(calls.length, 1, 'one caller still passes a dt, and it is the rig hook: ' + calls.map(l => l.slice(0, 40)).join(' | '));
assert.ok(calls[0].includes('__lk'), 'and that caller is __lk.step, not the frame loop');

/* 2. the target can never sit further from the avatar than the margin */
assert.match(app, /const _dx = cam\.target\.x - player\.x, _dy = cam\.target\.y - ay, _dz = cam\.target\.z - player\.z, _d = Math\.hypot\(_dx, _dy, _dz\);/, 'the lag is measured every frame');
assert.match(app, /if \(_d > 3\) \{ const _k = 3 \/ _d; cam\.target\.set\(player\.x \+ _dx \* _k, ay \+ _dy \* _k, player\.z \+ _dz \* _k\); \}/, 'and pulled back to three metres');

/* 3. the crossing starts on the aircraft, and the arrival restores the camera unconditionally */
assert.match(app, /cam\.target\.set\(player\.x, 3 \+ \(player\.alt \|\| 0\), 380\);/, 'the crossing camera starts at the aircraft, not fifteen metres under it');
assert.ok(!/cam\.target\.set\(player\.x, 3, 380\)/.test(app), 'and the old flat target is gone');
const restores = [...app.matchAll(/cam\.target\.set\(player\.x, worldData\.groundY\(player\.x, player\.z\) \+ 1\.55, player\.z\);/g)];
assert.equal(restores.length, 2, 'both arrival paths (the crossing and the journey) restore the camera on the player, found ' + restores.length);
/* abortTransit legitimately parks the target on the player it just returned them to, so the pin is on the CONDITIONAL form:
   no single line may both test the airport record and set the camera target */
const conditional = app.split('\n').filter(l => l.includes('if (g)') && l.includes('cam.target.set('));
assert.equal(conditional.length, 0, 'no arrival sets the camera target only when the airport record exists: ' + conditional.length);

/* the settle distance itself is untouched: this is a follow fix, not a framing change */
assert.match(app, /cam\.dist = restingDistance\(baseFov\(\)\)/, 'the resting distance is still what sets the settled framing');
console.log('camera follow: ok');
