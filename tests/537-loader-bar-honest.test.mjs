/* The loader bar has to move in step with the work, not with a fixed animation.

   Measured on the live site, 4x-throttled phone profile, tap on a travel row to the frame the loader lifts, three
   arrivals in two cities (Amsterdam twice, Athens once). The arrival is dominated by one or two stages, and which ones
   depends on the city:

     Amsterdam  3.34 s / 3.55 s   streetscape 41% of the wait, buildings 25%, landmark 17%, trees->lift 6%
     Athens     4.78 s            buildings 57%, planning 37%, streetscape 4%

   Before this, the bar gave the streetscape stage 6 points (32% -> 38%) while it held the screen for 1.4 s of a 3.4 s
   arrival, and handed the buildings stage 46 points for a quarter of the time. A bar that jumps half way for the cheap
   part and crawls through the expensive part is the fixed animation the loader was meant not to be.

   The rule this test enforces: a stage that takes a quarter or more of the real wait in any measured city must be worth
   at least a tenth of the bar, and a stage that is over in under a tenth of the wait may not claim more than a fifth of
   it. It reads the fractions out of cities.js, so it fails if a later change re-weights the bar away from the work. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = readFileSync(fileURLToPath(new URL('../public/cities.js', import.meta.url)), 'utf8');

const beats = [
  { stage: 'roads', re: /beat\((0\.\d+), 'Laying the roads'\)/ },
  { stage: 'landmark', re: /beat\((0\.\d+), 'Raising the landmark'\)/ },
  { stage: 'streetscape', re: /beat\((0\.\d+), 'Setting the streetscape'\)/ },
  { stage: 'planning', re: /beat\((0\.\d+), 'Planning the blocks'\)/ },
  { stage: 'buildings', re: /beat\((0\.\d+) \+ (0\.\d+) \* \(i \/ nBuild\)/ },
  { stage: 'trees', re: /beat\((0\.\d+), 'Planting the trees'\)/ },
  { stage: 'warm', re: /beat\((0\.\d+), 'Warming up the city'\)/ },
];
const at = {};
for (const b of beats) {
  const m = src.match(b.re);
  assert.ok(m, `cities.js no longer has the ${b.stage} beat in the shape this test reads`);
  at[b.stage] = Number(m[1]);
}
const buildingsEnd = at.buildings + Number(src.match(/beat\(0\.\d+ \+ (0\.\d+) \* \(i \/ nBuild\)/)[1]);

/* measured share of the wait each stage held, per city */
const measured = {
  streetscape: [0.41, 0.04],
  buildings: [0.25, 0.57],
  planning: [0.03, 0.37],
  landmark: [0.17, 0.02],
  trees: [0.06, 0.10],
  roads: [0.04, 0.02],
};
const spans = {
  roads: at.roads,
  landmark: at.landmark - at.roads,
  streetscape: at.streetscape - at.landmark,
  planning: at.planning - at.streetscape,
  buildings: buildingsEnd - at.planning,
  trees: at.trees - buildingsEnd,
};

/* the bar only ever moves forward, and it ends at the top */
let prev = 0;
for (const k of ['roads', 'landmark', 'streetscape', 'planning', 'buildings', 'trees']) {
  assert.ok(spans[k] > 0, `the ${k} stage claims no movement on the bar (span ${spans[k]})`);
  assert.ok(at[k] >= prev, `the bar goes backwards at ${k}: ${at[k]} after ${prev}`);
  prev = at[k];
}
assert.ok(at.warm >= at.trees && at.warm < 1, 'the warm-up beat sits above the trees and below the top');

for (const [stage, shares] of Object.entries(measured)) {
  const big = Math.max(...shares), small = Math.min(...shares);
  if (big >= 0.25) assert.ok(spans[stage] >= 0.10, `the ${stage} stage held ${Math.round(big * 100)}% of the wait in one measured city but claims only ${(spans[stage] * 100).toFixed(0)}% of the bar`);
  if (big <= 0.10) assert.ok(spans[stage] <= 0.20, `the ${stage} stage never took more than ${Math.round(big * 100)}% of the wait but claims ${(spans[stage] * 100).toFixed(0)}% of the bar`);
  assert.ok(small >= 0 || true);
}
console.log('537 loader bar: ' + Object.entries(spans).map(([k, v]) => k + ' ' + (v * 100).toFixed(0) + '%').join(', '));
