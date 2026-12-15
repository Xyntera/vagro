/* #571 the collect step is the one instruction a new player meets in the hub after the stamp. It used to be a count with no
   noun and no action: tapping it opened a list of goals. Now it names the nearest item and its tap turns the camera at it,
   the same way the landmark chip's bearing already works. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the collect chip names the nearest item rather than only counting', () => {
  assert.match(app, /const collectLabel = near && near\.type \? 'Collect ' \+ itemLabel\(near\.type\)/, 'the label names a type');
  assert.match(app, /if \(dl && dl\.textContent !== collectLabel\) dl\.textContent = collectLabel;/, 'and it is what the line shows');
});

test('tapping it points at the nearest item instead of opening a panel', () => {
  assert.match(app, /if \(missionStep\(\) === 'collect'\) \{ const t = missionTarget\(\); if \(t && player\)/, 'the collect step is handled first');
  assert.match(app, /cam\.yaw = Math\.atan2\(dx, dz\); pushToast\(Math\.round\(d\) \+ ' m that way'/, 'the tap turns the camera and says the distance');
});
