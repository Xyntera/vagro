'use strict';
/* #1424ze the movement model's speed table, and nothing else.

   This file is a table: a vehicle name in, units per second out, with the most permissive class as the default so an unknown vehicle
   is never a rejection nobody can explain. THAT IS ALL IT IS. The rule that decides whether a step is allowed lives in SQL, inside
   store.acceptPosition, and is executed against a real database by tests/db/accept-position-spec.test.mjs - see the paragraph below
   this table for why, and for what it costs to keep it there. */
/* #1494 THE DEFAULT IS THE SLOWEST CLASS, NOT THE FASTEST. It used to be 24 - the supercar - for any missing or unknown vehicle, and
   the client sends `veh: player.vkind || null`, so a player on foot, or a script with no vehicle field at all, was judged at 24 m/s:
   240 m of "walking" cost 9.5 s and the 400 m route goal cost about seventeen seconds and a JSON field. A gate that takes its own
   input from the caller is not a gate. Walking is the conservative default because it costs an honest player nothing and takes the
   cheap cheat away; the vehicle a player is actually riding still travels at its own class. */
const DEFAULT_MAX_SPEED = 5;
const SPEEDS = { walk: 5, bicycle: 9, scooter: 12, bike: 18, taxi: 15, car: 15, suv: 14, pickup: 13, van: 12, roadster: 20, supercar: 24, boat: 16 };

function speedFor(veh) {
  const s = SPEEDS[String(veh || '').toLowerCase()];
  return Number.isFinite(s) ? s : DEFAULT_MAX_SPEED; /* unknown and absent both mean walking */
}

/* #1424ze WHAT IS NOT HERE, AND WHY. The step rule lives in SQL, inside store.acceptPosition, because one statement is what makes
   two concurrent pings safe: read-then-write in JS would let both read the same previous point and both pass. This module used to
   carry a second implementation of the same arithmetic in JS, and the server never called it - a ghost function with a test that
   proved a rule the running system did not use. It is deleted rather than kept as documentation, and the SQL is pinned by
   tests/1424ze-movement-model-first-slice.test.mjs for what a source pin can prove: that the expression is the one written down.
   Proving the arithmetic itself needs a database, and the gate has none; that is the honest limit of the test. */
module.exports = { speedFor, SPEEDS, DEFAULT_MAX_SPEED };
