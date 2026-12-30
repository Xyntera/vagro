/* #304 visit streak: how many days in a row a player has opened the game.
   Pure and dependency free so the rules are testable without a server or a database.
   Days are UTC calendar days, and this file only does the arithmetic. Which day a caller means is the caller's decision, and
   there are two, on purpose: the streak uses the player's day, the traveller payout uses the server's (server.js, #1394). */
'use strict';
function dayOf(ts) { return new Date(ts).toISOString().slice(0, 10); }
function dayBefore(day) { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); }
/* visitStreak(previous streak, the day they were last seen, today) ->
   streak: the number to show now
   returned: they were here on an earlier day, so a return line is honest to show
   changed: the stored values need writing */
function visitStreak(prevStreak, prevDay, today) {
  const prev = Number(prevStreak) || 0;
  if (!prevDay) return { streak: 1, returned: false, changed: true };          // first ever visit
  if (prevDay === today) return { streak: Math.max(1, prev), returned: false, changed: prev < 1 }; // already counted today
  if (prevDay === dayBefore(today)) return { streak: prev + 1, returned: true, changed: true };    // yesterday: the streak grows
  return { streak: 1, returned: true, changed: true };                        // a gap: the streak starts again at one
}
/* #1477 A DAY IS KEPT BY A GOAL, NOT BY A VISIT.

   `visitStreak` above counts days OPENED, and the join handler advances it on any authenticated session - so the one number in the
   game that can go down costs nothing to keep. Open the app, do nothing, it grows. Measured in the first-session probe: the pill
   reads "1 day streak" at the end of a session in which the player collected once, and nothing on screen says the number can be
   lost, because at that price it cannot be.

   This is the rule that makes it cost something: a day counts when the player finished at least one goal in their own day. It is
   deliberately a SEPARATE function rather than a flag on `visitStreak`, because the two answer different questions and the old one
   is still the honest description of what the stored columns held before this rule. Same arithmetic, one gate: `keptToday` false
   leaves the number exactly where it was, and a gap still starts again at one.

   `today` is the player's own day (server.js builds it from `tz_offset`, #375); this file only does the arithmetic. */
function keptDay(prevStreak, prevDay, today, keptToday) {
  const prev = Number(prevStreak) || 0;
  if (!keptToday) return { streak: prev, changed: false };                 // nothing finished today, so today does not count yet
  /* #1477a A STORED DAY AHEAD OF TODAY IS NOT A GAP. A player who travels west, or crosses a date line, can have a `last_day` that is
     later than the day their clock now reports - and the gap branch below would read that as a broken streak and reset it to one,
     punishing exactly the person we are trying to win back for crossing a line. `>=` rather than `===`: leave the number where it
     is, write nothing, and let the next real day resolve it. This is pre-existing in `visitStreak` above, and it is fixed here rather
     than there because this file now owns the arithmetic the streak is made of. */
  /* #1510 IT IS LIVE FOR THE TRANSITION POPULATION, AND THAT IS THE REASON TO KEEP IT - NOT TRAVEL. The old justification was that a
     player could move between timezones and the day could walk backwards; the offset is now recorded once at join and never changes,
     so that route is closed. But a `last_day` written BEFORE the offset was frozen can sit ahead of `today` under the offset the
     account now holds: every player who joined before #1493 has exactly one such row, and for them the first day after the freeze is a
     window where the stored day is in the future. Holding the streak rather than resetting it is right for that window. Delete this
     branch only when no `last_day` predates the freeze, and say so with the query that proves it rather than with the word
     "unreachable". */
  if (prevDay >= today) return { streak: Math.max(1, prev), changed: prev < 1 }; // already counted, or the clock moved back
  if (prevDay === dayBefore(today)) return { streak: prev + 1, changed: true };   // yesterday counted and today does: it grows
  return { streak: 1, changed: true };                                     // a gap: the streak starts again at one
}
/* #1480 THE DAY IS KEPT BY A GOAL THE SERVER SAW, NOT BY THE CLIENT SAYING SO.
   `keptDay` above answers the arithmetic once you tell it whether today counts. It was told by the client (`body.kept`), which
   meant a REFUSED collect - the local count written before the award - could keep the day both on the pill and on the server. The
   server now records what it actually awarded, one row per player per day, and this function is the only thing that reads it.

   The five thresholds are the five goals in `public/next-thing.js` (collect 5, stamp 1, chat 1, city 2, route 400 m). They are
   repeated here rather than imported because the server does not load browser modules; a test reads the client's array and fails
   if the two lists disagree, so the copy cannot drift silently. */
/* #1487 CITY IS NOT IN THIS TABLE, because the rule does not count it (#972: the city came from the client's own string). A mirror that
   carries a threshold the rule ignores pins a value nothing reads, which is how a comparison test can stay green while the rule is
   wrong. What is left is the four the rule actually applies. */
const GOAL_DAY = { collect: 5, stamp: 1, chat: 1, route: 400 };
function goalDayKept(c) {
  const n = (k) => Number(c && c[k]) || 0;
  /* #1484 THE CITY GOAL IS NOT COUNTED HERE, ON PURPOSE, AND THAT IS A HOLE WE CHOSE OVER A LIE. It was counted from
     `kept_days.cities`, and that array was written from the ping's `city` field - the client's word. Two pings naming two cities
     kept the day without going anywhere (measured on a rig account: `{kerala, elysiumhub}` from two pings, no travel). That is the
     exact defect #970 removed one level up, so the goal comes out until the city can be derived from an ACCEPTED POSITION. The
     accepted step carries x and z, not a city id; deriving one means a point-in-city test against the city polygons, which the
     server does not have. When it does, add the city back here and write it from the accepted point, not from the body.
     The other three goals still keep a day, so the cost is one of four. (#1024 removed the city goal from DAILY_GOALS, and this line
     kept counting a set of five: the arithmetic is one of four now. A comment that states the wrong number is how the next reader
     reasons from a false premise.) */
  return n('collects') >= GOAL_DAY.collect || n('stamps') >= GOAL_DAY.stamp || n('chats') >= GOAL_DAY.chat ||
    n('metres') >= GOAL_DAY.route;
}
module.exports = { visitStreak, keptDay, dayOf, dayBefore, GOAL_DAY, goalDayKept };
