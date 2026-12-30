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

/* 1. #1510 THE CAMERA AND THE PLAYER RUN ON ONE CLOCK. This used to assert the opposite - the camera on the raw frame time, bounded
   at 0.25 s, while the player was stepped on a value capped at 0.05 s. The rig measurement behind that was real (at 10-15 fps a
   fully smoothed camera falls behind), but two things that must move together cannot advance on different clocks: on a phone that
   hitches to 80-120 ms the camera advanced two to three times further per frame than the player and then re-converged, and that
   relative motion is what a player describes as shaking. The rig case is kept by the SNAP in point 2 below, not by a second clock. */
assert.match(app, /const dtRaw = Math\.min\(\.25, \(t - lastT\) \/ 1000 \|\| \.016\), dt = Math\.min\(\.05, dtRaw\);/, 'two deltas still exist, one for the physics step and one for the things drawn from it');
assert.match(app, /updateCamera\(dt\);/, 'and the camera is updated with the same dt the player was stepped with');
assert.ok(!/updateCamera\(dtRaw\)/.test(app), 'and not with the raw frame time');
const loopLine = app.split('\n').find(l => /^\s*updateCamera\(dt\)/.test(l));
assert.ok(loopLine && !/dtRaw/.test(loopLine), 'the frame loop passes the clamped delta: ' + (loopLine || 'not found').slice(0, 80));

/* 2. the target can never sit further from the avatar than the margin */
assert.match(app, /const _dx = cam\.target\.x - player\.x, _dy = cam\.target\.y - ay, _dz = cam\.target\.z - player\.z, _d = Math\.hypot\(_dx, _dy, _dz\);/, 'the lag is measured every frame');
assert.match(app, /if \(_d > 3\) \{ const _k = 3 \/ _d; cam\.target\.set\(player\.x \+ _dx \* _k, ay \+ _dy \* _k, player\.z \+ _dz \* _k\); \}/, 'and pulled back to three metres');

/* 3. the crossing starts on the aircraft, and the arrival restores the camera unconditionally */
assert.match(app, /cam\.target\.set\(player\.x, 3 \+ \(player\.alt \|\| 0\), 380\);/, 'the crossing camera starts at the aircraft, not fifteen metres under it');
assert.ok(!/cam\.target\.set\(player\.x, 3, 380\)/.test(app), 'and the old flat target is gone');
const restores = [...app.matchAll(/cam\.target\.set\(player\.x, worldData\.groundY\(player\.x, player\.z\) \+ 1\.55, player\.z\);/g)];
/* #1572 a third path joins them: the card landing takes one step aside so the spawn's own sign is out of the shot, and the target
   has to move with the player it just moved. The pin is still "every arrival that moves the player re-seats the camera on them". */
assert.equal(restores.length, 3, 'every arrival path (the crossing, the journey and the card landing) restores the camera on the player, found ' + restores.length);
/* abortTransit legitimately parks the target on the player it just returned them to, so the pin is on the CONDITIONAL form:
   no single line may both test the airport record and set the camera target */
const conditional = app.split('\n').filter(l => l.includes('if (g)') && l.includes('cam.target.set('));
assert.equal(conditional.length, 0, 'no arrival sets the camera target only when the airport record exists: ' + conditional.length);

/* the settle distance itself is untouched: this is a follow fix, not a framing change */
assert.match(app, /cam\.dist = restingDistance\(baseFov\(\)\)/, 'the resting distance is still what sets the settled framing');
console.log('camera follow: ok');
