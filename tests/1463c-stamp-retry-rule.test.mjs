/* #1463c the stamp retry rule, driven rather than read.

   #1463 shipped with the comment and the test message both saying two failed attempts, and the code allowing three. The
   behaviour was right; the words and the test were wrong, and the test could not tell because it asserted the expression
   (`tries <= 2`) instead of the behaviour. The rule lives in public/stamp-retry.js now and this drives it.

   The property: the first failure speaks, the entry survives one more failure, the third drops it. Three attempts, then it
   stops - the stamp pays 120 points, the biggest single reward in the game, and a fourth attempt would be a loop on every
   request that comes back. */
import assert from 'node:assert/strict';
import { nextPending, shouldTell, STAMP_TRIES } from '../public/stamp-retry.js';

assert.equal(STAMP_TRIES, 3, 'three attempts: the first plus two retries');

/* the queue, driven failure by failure */
const first = nextPending(0, 'paris');
assert.deepEqual(first, { city: 'paris', tries: 1 }, 'the first failure keeps the entry, at one try');
assert.equal(shouldTell(first.tries), true, 'and it is the one that tells the player');

const second = nextPending(first.tries, 'paris');
assert.deepEqual(second, { city: 'paris', tries: 2 }, 'the second failure keeps it, at two tries');
assert.equal(shouldTell(second.tries), false, 'and it does not speak again');

const third = nextPending(second.tries, 'paris');
assert.equal(third, null, 'the third failure drops it: three attempts, then it stops');

/* nothing is queued past the bound, whatever is passed in */
assert.equal(nextPending(3, 'paris'), null, 'a fourth attempt is not queued');
assert.equal(nextPending(99, 'paris'), null, 'and neither is a hundredth');
assert.equal(shouldTell(3), false, 'the third failure is silent');
assert.equal(shouldTell(0), false, 'and nothing speaks before a failure');

/* the first failure always speaks, including after a gap: a stale count cannot silence it */
assert.equal(shouldTell(nextPending(null, 'paris').tries), true, 'a missing count is treated as the first failure');

console.log('1463c stamp retry: three attempts, the first failure speaks, the third drops it');
