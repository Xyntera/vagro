/* #341 the walk card said "Drag to walk to the gem." and named the verb without the object. Measured on the live domain with
   real touch events: a drag on the world moves the player 0.00 m, a drag on the thumb pad moves them 3.55 m. A player who
   follows the sentence literally drags the world, gets nothing, and there is no second chance at that instruction.
   The card now names the pad, in both its states - the eight-second nudge used to say "drag anywhere to walk", which the same
   measurement contradicts. This test fails on the shipped build. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

assert.ok(html.includes('<b>Drag the pad to walk.</b>'), 'the card names the object: the pad');
assert.ok(!html.includes('Drag to walk to the gem.'), 'and the old sentence is gone');
/* #599 the nudge no longer writes to a span the card does not have: it writes the card's own <b>, and its line names the pad
   the same way the static sentence does, so the two states still agree about the object. */
assert.ok(app.includes("moveHintEscalation(state._lmName)"), "the nudge line comes from the live goal");
assert.ok(app.includes("'Drag the pad to walk to ' + name"), 'and it names the pad, as the static card does (#1424k: it names the goal too, and prints no distance)');
assert.ok(!/drag anywhere to walk/.test(app.replace(/\/\*[\s\S]*?\*\//g, '')), 'no live string still claims dragging anywhere walks');
/* one sentence, no second line, no arrow: the ring highlights the pad and the sentence says what it is */
assert.ok(!/move-hint[\s\S]{0,200}(second line|→|➜)/.test(html), 'the card stays one sentence');
/* the ring is up whenever the card is up */
assert.ok(app.includes("el.hidden = false;\n  { const tc = document.getElementById('thumb-cue'); if (tc) tc.hidden = false; }"),
  'showing the card shows the ring with it');
/* the words have one source, and the static card agrees with it */
const hints = readFileSync(new URL('../public/lefty-hints.js', import.meta.url), 'utf8');
assert.ok(!/Drag to walk to the gem/.test(hints), 'the shared sentence module no longer names a verb without an object');
assert.equal((hints.match(/'Drag the pad to walk\.'/g) || []).length, 2, 'both the look and the walk variants name the pad');
console.log('walk card names the pad: ok');
