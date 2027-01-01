/* #341 the walk card said "Drag to walk to the gem." and named the verb without the object. Measured on the live domain with
   real touch events: a drag on the world moves the player 0.00 m, a drag on the thumb pad moves them 3.55 m. A player who
   follows the sentence literally drags the world, gets nothing, and there is no second chance at that instruction.
   The card now names the pad, in both its states - the eight-second nudge used to say "drag anywhere to walk", which the same
   measurement contradicts. This test fails on the shipped build. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

assert.ok(html.includes('<b>Drag the pad. Push to run, swipe up to jump.</b>'), 'the card names the object: the pad, and now the run and jump gestures with it');
assert.ok(!html.includes('Drag to walk to the gem.'), 'and the old sentence is gone');
/* #599 the nudge no longer writes to a span the card does not have: it writes the card's own <b>, and its line names the pad
   the same way the static sentence does, so the two states still agree about the object. */
assert.ok(app.includes("moveHintEscalation(state._lmName, metresToLandmark(), missionStep())"), "the nudge line is built from the live goal, its distance and its step, which is its guard");
/* #1424m the escalation stopped naming the pad: one job each. The static sentence teaches the pad, the escalation names the
   destination, so what this file pins now is that the two are different sentences and that the pad is named exactly once. */
/* #1641 the sentence gained the distance, so the property is that it names the destination by its own name and carries the
   distance on the same line - not the literal the sentence used to be */
assert.ok(app.includes("'Walk to ' + name"), 'the escalation names the destination by its own name (#1424u)');
assert.ok(app.includes("' · ' + metres + ' m.'"), 'and carries the distance on that same line (#1641)');
assert.ok(!/'Walk to the spire\.[^']*pad/.test(app), 'and does not name the pad again');
assert.ok(!/drag anywhere to walk/.test(app.replace(/\/\*[\s\S]*?\*\//g, '')), 'no live string still claims dragging anywhere walks');
/* one sentence, no second line, no arrow: the ring highlights the pad and the sentence says what it is */
assert.ok(!/move-hint[\s\S]{0,200}(second line|→|➜)/.test(html), 'the card stays one sentence');
/* the ring is up whenever the card is up */
/* #1585 SWEEP: this used to match the two statements ADJACENT, so inserting one line between them (a call that records the card
   for the one-text-slot rule) turned it red while the behaviour was unchanged. The property is that showing the card shows the
   ring, so it now reads the block around the card's own show and requires the ring's show inside it. */
const mhAt = app.indexOf("el._t0 = Date.now();");
const showBlock = mhAt > 0 ? app.slice(mhAt, app.indexOf('return true;', mhAt)) : '';
assert.match(showBlock, /thumb-cue[\s\S]{0,80}hidden = false/, 'showing the card shows the ring with it');
/* the words have one source, and the static card agrees with it */
const hints = readFileSync(new URL('../public/lefty-hints.js', import.meta.url), 'utf8');
assert.ok(!/Drag to walk to the gem/.test(hints), 'the shared sentence module no longer names a verb without an object');
/* #1583w THE SENTENCE GOT SHORTER, THE PROPERTY DID NOT. It was pinned as an exact string twice over, so shortening the hint turned
   it red. It now asserts what the line has to do: both variants say the same thing, and that thing names the pad and the two
   gestures. A one-line hint is the point of the change, so the pin must not require any particular length. */
const sent = (hints.match(/return '([^']*pad[^']*)';/g) || []).map(m => m.slice(8, -2));
assert.equal(sent.length, 2, 'both the look and the walk variants carry the hint');
assert.equal(new Set(sent).size, 1, 'and they are the same sentence');
assert.match(sent[0], /pad/, 'it names the pad');
assert.match(sent[0], /run/i, 'and teaches run');
assert.match(sent[0], /jump/i, 'and jump');
console.log('walk card names the pad: ok');
