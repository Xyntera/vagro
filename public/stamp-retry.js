/* #1463c THE STAMP RETRY RULE, in one place, so a test can drive it instead of reading the expression it lives in.

   #1463 shipped with the comment above `claimStamp` and the message in tests/1463 both saying two failed attempts, and the code
   allowing three: tries 1 keeps the entry and says the line, tries 2 keeps it silently, tries 3 drops it. Three is the better
   behaviour - the stamp pays 120 points, the biggest single reward in the game, and the retry exists for a response that was
   lost rather than for a server that refuses - so the code stays and the words and the test follow it. A test that asserted
   `tries <= 2` is how the wrong sentence survived: it read the expression, not the behaviour.

   The rule, driven below in tests/1463c: the first failure tells the player, the entry survives one more failure, and the third
   failure drops it. Three attempts in total, then it stops. */

export const STAMP_TRIES = 3; /* the first attempt plus two retries */

/* the pending entry after a failure, given the tries it already had */
export function nextPending(prevTries, city) {
  const tries = (Number(prevTries) || 0) + 1;
  return tries < STAMP_TRIES ? { city, tries } : null;
}

/* whether this failure is the one that speaks: once, on the first */
export function shouldTell(tries) {
  return Number(tries) === 1;
}
