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

module.exports = { arrivalState, arrivalStateView, ARRIVAL_STATES, REPLAY_TAPS };
