/* #319/#320 with Hints on, a phone's first screen carried three instructions at once: the mission chip, the walk card and a
   four-line tip toast in the middle ("Start at the Hub. Pick a place on the map and travel by walking, taxi, ferry or
   plane."). The fix is not a deferral - waiting only schedules the pile-up for the moment the mission pill arrives - it is
   that each tip is one short sentence, the tips do not fire on a phone at all, and the hints paragraph (#discovery-hud)
   is desktop-only up to 640px. This test fails on the build that shipped: the long paragraph is a tip, the tips fire on a
   phone, and #discovery-hud renders at every width. */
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

/* the tips fire on their own timer; the pile-up was #discovery-hud covering the chip, not the toast, so there is no
   deferral here (main's review, 08:41) */
assert.ok(app.includes("const tipsPhone = window.matchMedia('(max-width: 520px)').matches;"), 'the tips know the phone breakpoint');
assert.ok(app.includes("if (prefGet('hints', 'off') === 'on' && !tipsPhone) tips.forEach((t, i) => setTimeout("), 'and they do not fire on a phone, where Hints is the chip');
assert.ok(!app.includes('tipWhenClear'), 'and nothing defers them behind the walk card');
/* #320 the real block was #discovery-hud landing on the chip's band on a phone; the paragraph is desktop-only now */
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
assert.ok(css.includes('@media (max-width: 640px) { #discovery-hud { display: none !important; } }'), 'the hints paragraph is hidden on a phone and on foldables and portrait tablets up to 640');
assert.ok(!/@media \(min-width: 521px\)[^{]*\{[^}]*#discovery-hud[^}]*display: none/.test(css), 'and desktop keeps it');
console.log('first run tips: ok');
