'use strict';
/* #1424ze the movement model's arithmetic, in one place and without a database.

   The server does not simulate motion. It compares one claim with the last point it accepted, using its own receipt clock: a step is
   allowed when the distance is inside what the fastest legal thing could cover in the time that actually elapsed, plus a slack for
   clock and network jitter. Everything the model can get wrong is in this function, so it is testable without Postgres and without a
   client. */
const DEFAULT_MAX_SPEED = 24;   /* units per second, the supercar class - unchanged from MAX_SPEED in server.js */
const DEFAULT_SLACK = 12;       /* units of forgiveness per step: a stalled network, a sleeping phone, rounding */
const MAX_DT_S = 60;            /* a longer gap is not a long step, it is an absence: the player is where they say */
const SPEEDS = { walk: 5, bicycle: 9, scooter: 12, bike: 18, taxi: 15, car: 15, suv: 14, pickup: 13, van: 12, roadster: 20, supercar: 24, boat: 16 };

function speedFor(veh) {
  const s = SPEEDS[String(veh || '').toLowerCase()];
  return Number.isFinite(s) ? s : DEFAULT_MAX_SPEED;
}

/* prev: {x, z, city, ts} or null; next: {x, z, city}; now: ms since epoch (the server's receipt clock) */
function stepAllowed(prev, next, now, opts) {
  const o = opts || {};
  const maxSpeed = Number.isFinite(o.maxSpeed) ? o.maxSpeed : speedFor(o.veh);
  const slack = Number.isFinite(o.slack) ? o.slack : DEFAULT_SLACK;
  if (!next || !Number.isFinite(next.x) || !Number.isFinite(next.z)) return { ok: false, reason: 'no-position' };
  if (!prev || !Number.isFinite(prev.x) || !Number.isFinite(prev.z)) return { ok: true, reason: 'first' };
  /* a city change is a journey, and a journey is already recorded as an arrival; the model must not read it as a teleport */
  if (prev.city && next.city && prev.city !== next.city) return { ok: true, reason: 'moved-city' };
  const dtS = Math.min(MAX_DT_S, Math.max(0, (Number(now) - Number(prev.ts)) / 1000));
  if (!Number.isFinite(dtS)) return { ok: true, reason: 'no-clock' };
  const d = Math.hypot(next.x - prev.x, next.z - prev.z);
  if (d <= maxSpeed * dtS + slack) return { ok: true, reason: 'ok', distance: d, dt: dtS };
  return { ok: false, reason: 'too-fast', distance: d, dt: dtS, allowed: maxSpeed * dtS + slack };
}

module.exports = { stepAllowed, speedFor, SPEEDS, DEFAULT_MAX_SPEED, DEFAULT_SLACK, MAX_DT_S };
