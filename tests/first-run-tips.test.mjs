/* #319 with Hints on, a phone's first screen carried three instructions at once: the mission chip, the walk card and a
   four-line tip toast in the middle ("Start at the Hub. Pick a place on the map and travel by walking, taxi, ferry or
   plane."). The tips now wait while the walk card owns the screen, and each one is a single short sentence. This test fails
   on the build that shipped: the tips fire straight from a timer and the first one is the long paragraph. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the long paragraph is gone and each tip is one short line */
assert.ok(!app.includes('Start at the Hub. Pick a place on the map and travel by walking, taxi, ferry or plane'), 'the paragraph is not a tip any more');
const tipsLine = app.match(/const tips = \[(.*?)\];/s);
assert.ok(tipsLine, 'the tips list exists');
const tips = [...tipsLine[1].matchAll(/'([^']{1,80})'/g)].map(m => m[1]);
assert.equal(tips.length, 3, 'the list has the walk tip and two short lines of its own');
for (const t of tips) assert.ok(t.length <= 60, 'a hint is a sentence, not a paragraph: ' + t);

/* they wait for the walk card, and the wait is capped */
assert.ok(app.includes('const tipWhenClear = (text, delay, tries) => setTimeout(() => {'), 'tips go through a scheduler that looks at the slot');
assert.ok(app.includes('if (card && !card.hidden && tries > 0) { tipWhenClear(text, 1500, tries - 1); return; }'), 'a tip waits while the walk card is up');
assert.ok(app.includes('tips.forEach((t, i) => tipWhenClear(t, 2500 + i * 4200, 20));'), 'and the retry is capped');
assert.ok(!/tips\.forEach\(\(t, i\) => setTimeout\(\(\) => pushToast\(t, 'tip', true\)/.test(app), 'nothing fires a tip without checking the slot');
console.log('first run tips: ok');
