/* arrival-state.js - what a session row is evidence OF.

   WHY THIS EXISTS. On 1 Jan the two sessions the project called "real arrivals" were Huu and superwince. superwince's row
   reads like a person: a trusted tap, moved at 2.8 s, 7 collected, a stamp, a chat. Huu's row does not: the tap that started
   play came through the boot replay, moved is false, all six position rows are the spawn point to two decimals, and nothing
   was collected, stamped or said in 45 seconds. The count that got quoted to the owner said two people arrived. A number
   that cannot tell a person from a boot that stood still is not a measurement, it is a hope with a digit on it.

   THE THREE STATES, and what each one means when it is quoted:
   - played        the row carries something a person did: movement, a collect, a stamp, or a chat.
   - booted-and-still  none of that, AND the start came through the replay path (an untrusted tap replayed from the boot
                   script, or a plain synthetic click). This is the state Huu is in. It is not "a person who bounced": a
                   bounce leaves a person's own tap and, in practice, some movement. It is a boot that stood still.
   - unknown       none of that, and the start was NOT the replay path: a trusted tap with no play, or no tap recorded at
                   all. Nothing here says whether a person or a script produced it, and this file does not guess.

   The states are exclusive and they are never summed into each other. `arrivalStateView` answers null when the database did
   not answer, because "not measured" must never look like "measured zero" (the rule rig-split.js already carries).
*/
'use strict';

const REPLAY_TAPS = new Set(['boot-replay', 'synthetic']);
const ARRIVAL_STATES = ['played', 'booted-and-still', 'unknown'];

function arrivalState(s) {
  if (!s) return 'unknown';
  const played = !!s.moved || Number(s.collected) > 0 || !!s.stamped || !!s.chat;
  if (played) return 'played';
  return REPLAY_TAPS.has(String(s.load_tap_source)) ? 'booted-and-still' : 'unknown';
}

/* rows -> counts. A missing answer is null, never zeros. */
function arrivalStateView(rows) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const r = rows[0] || {};
  const played = Number(r.played);
  const booted = Number(r.booted_still);
  const unknown = Number(r.unknown);
  if (!Number.isFinite(played) || !Number.isFinite(booted) || !Number.isFinite(unknown)) return null;
  return { played, bootedAndStill: booted, unknown, rule: 'played = moved, collected, stamped or chatted; booted-and-still = none of those and the start came through the replay path; unknown = none of those and no replay path' };
}


/* THE SAME RULE IN SQL, IN THIS FILE, SO THE TWO CANNOT DRIFT. #1646: the first version of the SQL computed replay as
   `load_tap_source IN (...)`, which is NULL when the column is NULL - so `NOT played AND NOT replay` was NULL too, and every
   session written before the column existed landed in no bucket at all. The module called those rows unknown. A number quoted
   off one and a dashboard showing the other would differ by exactly those rows. Both now say unknown for a NULL tap, and
   tests/db/arrival-state.test.mjs runs this string and the module over the same rows and asserts they agree. */
const ARRIVAL_STATE_SQL = `SELECT
    count(*) FILTER (WHERE played)::int AS played,
    count(*) FILTER (WHERE NOT played AND replay)::int AS booted_still,
    count(*) FILTER (WHERE NOT played AND NOT replay)::int AS unknown
  FROM (SELECT (COALESCE(s.moved,false) OR COALESCE(s.collected,0) > 0 OR COALESCE(s.stamped,false) OR COALESCE(s.chat,false)) AS played,
               COALESCE(s.load_tap_source IN ('boot-replay','synthetic'), false) AS replay
        FROM funnel_sessions s LEFT JOIN players p ON p.id = s.player_id
        WHERE p.test_marker IS NULL AND s.started_at >= $1) q`;

module.exports = { arrivalState, arrivalStateView, ARRIVAL_STATES, REPLAY_TAPS, ARRIVAL_STATE_SQL };
