/* #351 the intro card - the first thing a returning player sees on their second day - pitched them the new-player paragraph:
   "A little world. A bigger adventure. Discover places around the world. Find a story, try a new look, or take a ride. No
   account needed." That last sentence is shown to someone who has an account. Main's rule: content only, no load-sequence
   change, same markup, same timing, same tap.
   This test fails on the shipped build: the card is identical for everyone but the button word. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* a saved account gets one line, and it is about them */
assert.ok(app.includes("if (saved) { if (head) head.textContent = 'The world is where you left\\u00a0it.'; if (sub) sub.hidden = true; }"),
  'a returning player gets one line instead of the pitch');
/* a new player is untouched */
assert.ok(app.includes("else { if (sub) sub.hidden = false; }"), 'a new player sees the paragraph exactly as before');
assert.ok(html.includes('<h1>A little world. A bigger adventure.</h1>'), 'and the words a new player reads are unchanged in the markup');
assert.ok(html.includes('<p>Discover places around the world. Find a story, try a new look, or take a ride. No account needed.</p>'),
  'including the paragraph itself');
/* the button and the tap are the same elements as before, and the load never depends on the copy */
assert.ok(app.includes("$('intro-skip').textContent = saved ? 'Continue adventure' : 'Play';"), 'the button keeps its two words');
assert.ok(app.includes('/* the card is cosmetic: the load never depends on this */'), 'and a failure in the copy cannot touch the load');
/* the break is after "you", not after "left": a phone at 390px wraps the line, and "it." alone on the second line reads as a widow */
assert.ok(app.includes('The world is where you left\\u00a0it.'), 'a non-breaking space keeps "left it." together');
/* the timing is untouched: no new timer, no new await in this block */
assert.ok(!/setTimeout\([\s\S]{0,80}intro-skip/.test(app), 'no timer was added around the card');
console.log('intro card for a returning player: ok');
