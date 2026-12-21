'use strict';
/* #1424ze the movement model's arithmetic, in one place and without a database.

   The server does not simulate motion. It compares one claim with the last point it accepted, using its own receipt clock: a step is
   allowed when the distance is inside what the fastest legal thing could cover in the time that actually elapsed, plus a slack for
   clock and network jitter. Everything the model can get wrong is in this function, so it is testable without Postgres and without a
   client. */
const DEFAULT_MAX_SPEED = 24;   /* units per second, the supercar class - unchanged from MAX_SPEED in server.js */
const SPEEDS = { walk: 5, bicycle: 9, scooter: 12, bike: 18, taxi: 15, car: 15, suv: 14, pickup: 13, van: 12, roadster: 20, supercar: 24, boat: 16 };

function speedFor(veh) {
  const s = SPEEDS[String(veh || '').toLowerCase()];
  return Number.isFinite(s) ? s : DEFAULT_MAX_SPEED;
}

/* #1424ze WHAT IS NOT HERE, AND WHY. The step rule lives in SQL, inside store.acceptPosition, because one statement is what makes
   two concurrent pings safe: read-then-write in JS would let both read the same previous point and both pass. This module used to
   carry a second implementation of the same arithmetic in JS, and the server never called it - a ghost function with a test that
   proved a rule the running system did not use. It is deleted rather than kept as documentation, and the SQL is pinned by
   tests/1424ze-movement-model-first-slice.test.mjs for what a source pin can prove: that the expression is the one written down.
   Proving the arithmetic itself needs a database, and the gate has none; that is the honest limit of the test. */
module.exports = { speedFor, SPEEDS, DEFAULT_MAX_SPEED };
