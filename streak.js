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
  if (prevDay === today) return { streak: Math.max(1, prev), changed: prev < 1 }; // already counted today
  if (prevDay === dayBefore(today)) return { streak: prev + 1, changed: true };   // yesterday counted and today does: it grows
  return { streak: 1, changed: true };                                     // a gap: the streak starts again at one
}
module.exports = { visitStreak, keptDay, dayOf, dayBefore };
