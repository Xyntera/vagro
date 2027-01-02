/* #1691 ONE LINE AT A TIME.

   With the mission line at the top, the first ten seconds said "collect" three times: the line, the left chip, and the bottom
   legend ("Walk over things to collect"). Glaqz has asked three times for less text on screen, so the fix is not a fourth place
   to say it - it is retiring the duplicates and keeping each instrument for the moment it is useful.

   What stays: the mission line (top, always, changes with the step). What leaves: the legend's sentence, which was the mission
   line in different words. What changes: the legend is controls only and fades once the player has moved and looked; the collect
   chip appears only when a target is within about 25 m. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('the legend is controls only: the mission line says what to do, the legend says how', () => {
  const hints = html.slice(html.indexOf('<div class="lk-hints">'), html.indexOf('</div>', html.indexOf('<div class="lk-hints">')));
  assert.doesNotMatch(hints, /Walk over things to collect/, 'the sentence the mission line already says is not repeated at the bottom');
  assert.match(hints, /WASD to move/, 'the keys stay: they are the one thing a desktop stranger cannot guess');
  assert.match(hints, /Shift to run/);
  assert.match(hints, /Drag to look/);
});

test('the legend fades once the player has moved and looked, and is not permanent furniture', () => {
  assert.match(css, /body\.lk-moved\.lk-looked \.lk-hints\{opacity:0/, 'both facts, not either: a player who has walked without looking still needs to be told how to look');
  assert.match(css, /prefers-reduced-motion[^}]*lk-moved\.lk-looked/, 'and the fade is off for a player who asked for less motion');
  const body = bodyOf(app, "canvas.addEventListener('pointermove'");
  assert.match(body, /lk-looked/, 'the look is recorded where the drag actually happens');
  assert.match(body, />= 2/, 'and a tap is not a look: two pixels of travel before it counts');
});

test('the collect chip appears only when a target is close', () => {
  const rule = new Function('metres', 'limit', bodyOf(app, 'function chipWithin(').replace(/^\{/, '').replace(/\}$/, ''));
  assert.equal(rule(12), true, 'twelve metres is close');
  assert.equal(rule(25), true, 'twenty-five is the limit itself');
  assert.equal(rule(25.1), false, 'and past it the chip is noise');
  assert.equal(rule(120), false);
  assert.equal(rule(NaN), false, 'a distance that cannot be read is not a reason to show it');
  assert.equal(rule(12, 10), false, 'the limit is an argument, not a constant buried in the rule');
  assert.match(app, /if \(nearM === null \|\| !chipWithin\(nearM\)\) \{ el\.hidden = true; return; \}/, 'the collect step hides the chip when the target is far AND when there is no target at all - a count with no distance is the second voice the mission line already covers');
  assert.match(app, /const nearM = \(near && player\) \? Math\.hypot\(player\.x - near\.x, player\.z - near\.z\) : null/, 'and the distance is the one to the target the step names, not to some other pickup');
});
