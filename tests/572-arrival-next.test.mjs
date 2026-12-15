/* #572 the arrival card is the one moment every new player meets. In a trail city it already named the next stop; in the hub
   it ended with "in your passport" and nothing to do next. One line now says the next step, and it stays out of the way when
   the trail line is already saying it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('the card carries a next-step line', () => {
  assert.match(html, /<div id="la-next" hidden><\/div>/, 'the card has the element');
  assert.match(app, /Next: collect the glowing items here/, 'and the collect sentence');
  assert.match(app, /Next: find the little traveler hiding nearby/, 'and the traveler sentence');
});

test('it does not compete with the trail line', () => {
  assert.match(app, /if \(!\(state\._trailLine && state\._trailCity === state\.city\)\)/, 'the trail line wins when there is one');
});
