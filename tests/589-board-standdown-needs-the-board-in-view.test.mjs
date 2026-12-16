/* The token-board standdown must require the board to be in front of the camera.

   #376 stands the goal pill and the daily line down at a board because "the board is what the player is reading", and it used
   distance as the proxy for that: within (p.r || 6) + 29 = 35 m of a "$<SYM> Tower". Measured on the live build, walking
   straight away from the spire from spawn: at 45 m from the spire the chip read "Stamp - Elysium Spire - 45 m" and was
   visible; at 48 m the body carried lk-at-board and the chip had no box, and it stayed that way through 50, 60, 70 and 80 m
   - with the daily line and the goal pill also down, and the board behind the player, out of view. 35 m is a postcode, not a
   reading distance.

   The standdown now also requires the dot of the camera's forward direction against the direction to the tower to clear a
   threshold. The test pins the threshold, the geometry it is applied to, and that the three elements are still keyed on the
   one class the tick sets.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const css = readFileSync(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8');

function tick() {
  const i = app.indexOf('atBoard = worldData.places.some(');
  assert.ok(i > 0, 'the atBoard tick exists');
  return app.slice(i, app.indexOf('});', i) + 3);
}

test('the threshold is stated, and it is a facing test rather than a distance alone', () => {
  assert.match(app, /const BOARD_FACE_DOT = 0\.5;/, 'one named constant, 0.5 = a 60 degree half-angle');
  const t = tick();
  assert.match(t, /Math\.sin\(cam\.yaw\) \* dx \+ Math\.cos\(cam\.yaw\) \* dz\) \/ d > BOARD_FACE_DOT/, 'the camera forward dot the direction to the tower');
  assert.match(t, /d > 0 && \(Math\.sin/, 'a zero distance cannot divide by zero');
});

test('the radius and the tower test are still there, so the facing test only narrows the standdown', () => {
  const t = tick();
  assert.match(t, /p\.name\.charAt\(0\) === '\$' && p\.name\.indexOf\('Tower'\) > 0/, 'still a token tower');
  assert.match(t, /if \(d >= \(p\.r \|\| 6\) \+ 29\) return false;/, 'still the 35 m radius');
});

test('all three instruction lines still stand down on the one class the tick sets', () => {
  assert.match(app, /document\.body\.classList\.toggle\('lk-at-board', atBoard\)/, 'the class is still the single switch');
  const m = /body\.lk-at-board[^{]*\{[^}]*\}/.exec(css);
  assert.ok(m, 'the standdown rule exists');
  for (const id of ['#first-goal', '#daily-line', '#landmark-hint']) assert.ok(m[0].includes(id), id + ' stands down at a board');
});

test('the threshold leaves a half-turned player with the HUD, which is the point of the change', () => {
  /* 60 degrees off dead ahead is dot 0.5; 65 degrees is 0.42. The pinned number is the boundary the live rig measures either
     side of: inside it the board is being read, outside it the player has an instruction again. */
  const dot = (deg) => Math.cos(deg * Math.PI / 180);
  assert.ok(dot(55) > 0.5, '55 degrees off is inside the standdown');
  assert.ok(dot(65) < 0.5, '65 degrees off is outside it, so the HUD is back');
});
