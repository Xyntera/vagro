/* #1431 A RETURN IS A GAP, NOT AN AGE.

   `returnedBefore` used to be "this account joined more than thirty minutes ago", so a player who reloaded three times in a minute
   was greeted three times: "Welcome back" for something that did not happen. The row cannot tell a reload from a return - both
   leave one behind - but the time since the last session can.

   The rule, in one place so the server and its test cannot drift:
     - no earlier session at all (prev !== true) -> not a return
     - a last session time and the gap is at least RETURN_GAP_MS -> a return
     - no last session time (an older database, a read that failed) -> fall back to account age, which is what the code did before
       this file existed, so a missing timestamp makes the greeting conservative rather than noisy
   `null` still means "unanswered" and is never a return: a request the server was never told about is not a player who left. */
const RETURN_GAP_MS = 30 * 60 * 1000;

function isReturn({ prev, joinedAt, lastSessionAt, now = Date.now(), gapMs = RETURN_GAP_MS } = {}) {
  if (prev !== true) return false;
  const last = lastSessionAt ? new Date(lastSessionAt).getTime() : null;
  if (Number.isFinite(last)) return (now - last) >= gapMs;
  const joined = joinedAt ? new Date(joinedAt).getTime() : null;
  if (!Number.isFinite(joined)) return false;
  return (now - joined) > gapMs;
}

module.exports = { isReturn, RETURN_GAP_MS };
