/* #1566 A VISITOR WHO ARRIVES FROM A SHARE CARD IS TOLD WHY THEY ARE THERE, in the game's own mission line.

   The card link already carried the city, the landmark and the card id, and nothing used them to say anything. A first-time
   visitor landed in a strange city with no acknowledgement that a person had put them there. This draws one sentence in the
   existing line - not a toast, because the game does not use pop-ups - with no name, because the card is shareable and the
   stamper does not know who is arriving, and with relative time only, because that is the only fact the link carries.

   Each assertion goes red if its line is removed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the card link carries when the stamp happened', () => {
  assert.match(server, /\+ '&stamp=' \+ Math\.floor\(new Date\(card\.created_at\)\.getTime\(\) \/ 1000\)/,
    'epoch seconds ride with the link, and the client owns the wording');
});

test('the client reads it once and then forgets it', () => {
  assert.match(app, /sessionStorage\.setItem\('vagro_cardstamp'/, 'the stamp time is captured from the link');
  const body = bodyOf(app, 'function syncDailyLine() {');
  assert.match(body, /sessionStorage\.removeItem\('vagro_cardstamp'\)/, 'and consumed once, so a later render cannot redraw it');
});

test('the line says someone, never a name, and shows relative time', () => {
  const body = bodyOf(app, 'function syncDailyLine() {');
  assert.match(body, /'Someone stamped this place'/, 'the sentence names no one');
  assert.ok(!/stamped this place.*\+ *(?:name|who|player)/.test(body), 'and never appends a person');
  assert.match(body, /mins < 1 \? 'just now'/, 'the time is relative');
  assert.match(body, /setTimeout\(\(\) => \{ state\._cardLine = 0;/, 'and the line hands itself back after twelve seconds');
});

test('a card with no stamp time draws nothing rather than guessing', () => {
  const body = bodyOf(app, 'function syncDailyLine() {');
  /* #1567 the guard is two lines now: the shown flag keeps the slot while the sentence is up, and the draw itself still needs a
     real stamp time. Both are asserted, because dropping either changes what a visitor sees. */
  assert.match(body, /if \(state\._cardLineShown\) return;/, 'the line holds the slot while it is up');
  assert.match(body, /if \(state\._cardLine > 0\) \{/, 'and draws only with a real stamp time');
});
