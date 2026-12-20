/* #1401 the join card promised something the world does not do.

   "Your first gem is about twenty steps ahead." Measured on the live build at spawn, before the player moved, in three cities
   (rig: /home/sandbox/rig/firstgem.js, which reads the nearest live pickup and the cosine between the camera's forward and the
   direction to it, so 1 is dead ahead and -1 is directly behind):

     mumbai   nearest gem 11.54 units, ahead score -0.89
     kerala   nearest gem  2.79 units, ahead score -0.81
     tokyo    nearest gem 19.06 units, ahead score  0.64

   The spawn faces the spire, which is the mission's first step, so in two of the three the promised gem was behind the player
   and in kerala it was three steps away rather than twenty. A first-timer reads "ahead", walks forward, and finds nothing.

   The copy now says what is true: the gem is close by, and turning round is how you find it if it is not in view. The
   direction is not a promise the spawn can keep while it faces the landmark, so the sentence does not make it.

   Fails on d32430e, where the promise claims the gem is ahead. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

const m = html.match(/<p class="lk-note" id="ob-promise">([^<]*)<\/p>/);
assert.ok(m, 'the join card still carries its promise line');
const promise = m[1].trim();

assert.ok(!/\bahead\b/i.test(promise), 'it does not claim the gem is ahead, which the spawn does not do: ' + promise);
assert.match(promise, /close by/i, 'it says the gem is near, which every measured city was: ' + promise);
assert.match(promise, /turn around/i, 'and it says what to do when the gem is behind you: ' + promise);
assert.ok(promise.length <= 90, 'it stays one short line on a phone card: ' + promise.length + ' chars');

console.log('1401 join card: the promise names a gem that is close by and says to turn round for it');
