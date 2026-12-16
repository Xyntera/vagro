/* #593 the stamp card stops saying "Goal done: Stamp a landmark".

   Measured on the live build at 360x640, a first stamp's card carried six lines and three buttons: the landmark name, the
   landmark fact, the goal line, the points line, the passport line, the next step, and Leave a line / Share this / Close. The
   goal line is the only one telling the player something they did themselves, and the points line under it confirms the stamp
   better than a sentence announcing it. The other five each carry something the player does not already have.

   Fails on the pre-change file: showArrival wrote 'Goal done: Stamp a landmark' into #la-goal when the stamp completed the goal. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the card's own code only, comments stripped: the fix's comment names the line it removed, and a pin that matches prose fails
   for the wrong reason. The generic goal toast (#984) is a different surface and still says it. */
const card = app.slice(app.indexOf('function showArrival(nm)'), app.indexOf('function reopenStampCard')).replace(/\/\*[\s\S]*?\*\//g, '');

assert.ok(!/Goal done: Stamp a landmark/.test(card), 'the card does not announce the goal the player just finished');
assert.ok(/gl\.textContent = ''; gl\.hidden = true;/.test(card), 'the goal element is cleared rather than left to inherit text on a reopen');

/* the five lines that stay, each pinned to its own writer */
assert.ok(app.includes("$('la-name').textContent = nm.replace("), 'the landmark name');
assert.ok(app.includes('const fact = LANDMARK_FACTS[state.city] ||'), 'the landmark fact');
assert.ok(app.includes("$('la-award')"), 'the points line');
assert.ok(app.includes("$('la-passport')"), 'the passport line');
assert.ok(app.includes("$('la-next')"), 'the next step');

console.log('the stamp card says five things, not six: ok');
