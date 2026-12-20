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
module.exports = { visitStreak, dayOf, dayBefore };
