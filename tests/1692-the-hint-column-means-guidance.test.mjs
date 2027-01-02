/* #1692 A COLUMN THAT COULD ONLY EVER SAY NO.

   hint_at_3s sampled #move-hint, and #move-hint is gated on touch. On a desktop the element is hidden by design, so the column
   read false for every desktop session whatever the player saw - and the one real row that has a reading at all is exactly that:
   a false from a browser with maxTouchPoints 0. The column was measuring a card that browser was never going to draw.

   The question a reader assumes the column asks is "was the game showing this player any guidance at three seconds". It now asks
   that: the walk card on a phone, or the mission line, which every player gets on every device. Same column, same name, a question
   it can actually answer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const probe = bodyOf(app, 'function armFirstTouchProbe(');

test('the sample counts the mission line, not only the touch-gated card', () => {
  assert.match(probe, /const hintShown = \(\) => visibleBox\(moveHintEl\(\)\) \|\| visibleBox\(document\.getElementById\('mission-line'\)\)/,
    'either surface counts: the card on a phone, the line everywhere');
  assert.match(probe, /const visibleBox = \(el\) =>/, 'and both are judged by the same visibility rule, so one cannot pass on a different standard than the other');
});

test('the visibility rule still refuses the two ways this probe has been wrong before', () => {
  /* #1631: offsetParent is null for a fixed element, visible or not - so the rule must not use it. #1632: the card is drawn a
     frame after the player becomes playable, so the sample is taken at three seconds rather than on that frame. */
  const rule = bodyOf(app, 'const visibleBox = (el) =>');
  assert.doesNotMatch(rule, /offsetParent/, 'the rule that read false for every player is not back');
  assert.match(rule, /getBoundingClientRect/, 'a real box is the evidence');
  assert.match(rule, /el\.hidden/, 'and a hidden element is not showing anything');
});

test('the mission line does not print the city in brackets', () => {
  const plain = new Function('name', bodyOf(app, 'function landmarkPlainName(').replace(/^\{/, '').replace(/\}$/, ''));
  assert.equal(plain('Gateway of India (Mumbai)'), 'Gateway of India', 'the parenthetical is stripped: it is a detail nobody needs in a sentence they read once');
  assert.equal(plain('Giza pyramids (Giza, near Cairo)'), 'Giza pyramids', 'and a name that is nothing but a bracket keeps its head noun');
  assert.equal(plain('Big Ben'), 'Big Ben', 'a name with no bracket is untouched');
  assert.equal(plain(''), '');
  assert.match(app, /landmarkPlainName\(landmarkPlaceName\(/, 'the line uses it, so the rule is not written for a test that nothing calls');
  const text = new Function('step', 'city', 'landmark', bodyOf(app, 'function missionLineText(').replace(/^\{/, '').replace(/\}$/, ''));
  assert.equal(text('stamp', 'mumbai', 'Gateway of India'), 'Stamp Gateway of India');
});
