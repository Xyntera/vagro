/* #1465 the goal pill is off by default, and it is a setting rather than a removal.

   Glaqz, 8:30am 28 Dec, pointing at his own screenshot of the play screen: "Remove the arrow mark shit visit another coty etc
   all shit make it like a setting turn off default shit". The pill that floats over the world - "Visit another city ›" and the
   mission steps it carries - appeared unbidden and could not be turned off, and his standing taste is one line and no pop-up
   text over the world.

   The property, in two halves that must both hold:
     1. nothing appears over the world unless the player switched it on, and the default is off;
     2. nothing is removed - the mission still runs, the map and the travel panel still work, and the pill comes back the
        moment the setting is switched on, without a reload.

   Structural, because the pill is bound to the DOM and the frame loop. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* 1. THE DEFAULT IS OFF, and the guard is the first thing the pill's own function does. */
const sync = bodyOf(app, 'function syncFirstGoal(');
const guardAt = sync.indexOf("if (prefGet('goalpill', 'off') !== 'on')");
assert.ok(guardAt > 0, 'the pill reads the setting');
const firstShow = sync.indexOf('el.hidden = false');
assert.ok(guardAt < firstShow, 'and the guard comes before anything can show it');
assert.ok(guardAt < sync.indexOf('el.hidden'), 'the guard is what hides it');
/* no positional slice: the whole body, matched exactly. A guessed window here is the thing #1400 refuses, and it refused this
   file's first version - the ratchet caught a window written by the person who had just repaired two of them. */
assert.match(sync, /if \(prefGet\('goalpill', 'off'\) !== 'on'\) \{ if \(!el\.hidden\) el\.hidden = true; return; \}/, 'off means hidden and done: nothing else in the function runs');

/* the default is off, in the read as well as in the guard's comparison */
assert.match(sync, /prefGet\('goalpill', 'off'\)/, 'an unset preference reads as off');

/* 2. THE SETTING EXISTS, IS LABELLED, AND IS OFF AS SHIPPED. */
assert.match(html, /<button id="st-pill" aria-pressed="false" aria-label="Show the goal pill">Off<\/button>/, 'the row ships reading Off');
assert.match(html, /<b>Goal pill<\/b>/, 'and it is named in the settings panel');
assert.match(app, /gb\.onclick = \(\) => \{ prefSet\('goalpill'/, 'the toggle writes the preference');
assert.match(app, /\$\('st-pill'\); if \(gb\) \{ const on = prefGet\('goalpill', 'off'\) === 'on'; gb\.textContent = on \? 'On' : 'Off'/, 'and the row repaints from it');

/* 3. NOTHING IS REMOVED. The mission, the map and the travel panel are the feature; the pill was one surface. */
assert.match(app, /function missionStep\(/, 'the mission still exists');
assert.match(app, /function openTravelAt\(/, 'travel still opens from the map and the menu');
assert.match(app, /function bumpGoal\(/, 'and progress still counts');
assert.ok(!/goalpill/.test(html.replace(/st-pill/g, '')), 'the preference is not baked into the markup as a second source of truth');

console.log('1465 goal pill: off by default, switchable, and nothing removed');
