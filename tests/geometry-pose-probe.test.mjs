/* #372 the frame-budget harness cannot be compared across days: it samples geometry after a 20 s timed walk, so a faster
   machine ends up looking at different geometry. The pose probe is the cross-day check, and this test keeps both facts -
   the instrument and the reason - from being quietly lost. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const probe = readFileSync(new URL('../dev/geometry-pose-probe.mjs', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../ops/FRAME-BUDGET.md', import.meta.url), 'utf8');

/* the probe does not move the camera, and it takes more than one sample */
assert.ok(!/keyboard\.down/.test(probe), 'the pose probe never presses a key: a walk would make the pose depend on frame rate');
assert.ok(!/WALK_MS|DRIVE_MS/.test(probe), 'and it has no timed phase');
assert.ok(/for \(let k = 0; k < 3; k\+\+\)/.test(probe), 'three samples per city');
assert.ok(/requestAnimationFrame\(\(\) => requestAnimationFrame/.test(probe), 'two frames apart, so a dropped frame cannot move the number');
assert.ok(/window\.__lk\.loadCity\(i\)/.test(probe), 'it loads each city through the game itself');

/* the doc says which instrument answers which question, with the measured spread */
assert.ok(/not a cross-day regression check/.test(doc), 'the frame-budget harness is labelled as a snapshot');
assert.ok(/1,672 triangles, 25 draw calls and a 1,533 ms median/.test(doc), 'with the spread it was measured to have');
assert.ok(/identical to the triangle in all 40 cities/.test(doc), 'and the pose probe is labelled with its own stability');
assert.ok(/one pose per city/.test(doc), 'including what it cannot see');
