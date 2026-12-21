/* #1424zb the card's own cost, measured where a player pays it.

   The morning's question was whether the join card freezes for a real player while the world's shaders link behind it, and the only
   evidence was a software renderer and three stored sessions. load_ms says how long the world took and load_tap_ms says how long the
   player waited to be able to move; neither says how long the screen sat still after the finger landed. This records that: the first
   frame requested from the tap's own handler, measured from the event's timestamp, stored per session as card_tap_ms.

   Fails on deb2b460: no card_tap_ms exists in the client or the schema. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* the measurement exists, and it is anchored to the tap's own clock rather than the handler's */
const tap = app.slice(app.indexOf('function noteTap(ev)'), app.indexOf('function loadCity(id, opts)'));
assert.ok(tap.length > 0, 'noteTap is still the one place that sees a tap');
assert.match(tap, /requestAnimationFrame\(function \(\)/, 'one frame is requested from the tap, so the wait is what the browser actually took');
assert.match(tap, /performance\.now\(\) - tapClock/, 'and it is measured from the event timestamp, not from when the handler ran');
assert.match(tap, /state\._cardTapMs = d/, 'kept for the session');

/* a sample that cannot be trusted is not stored as a number */
assert.match(tap, /Number\.isFinite\(d\) && d >= 0 && d < 600000/, 'a negative or absurd wait is dropped rather than stored');

/* and it rides the same sample the load does, because it is the same moment */
assert.match(app, /if \(typeof state\._cardTapMs === 'number' && !got\.cardTap\) out\.cardTapMs = state\._cardTapMs;/, 'it rides the ping on its own field');
assert.ok(!/cardTapMs: typeof state\._cardTapMs/.test(app), 'and NOT the load sample, which is built at the first reveal - before Play is tapped on a cold arrival, so a value riding it would be null for the very session it describes');

/* the server stores it on the session row, in the one write path that already holds the load */
assert.match(server, /ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS card_tap_ms int/, 'the column exists');
assert.match(server, /async cardTapMark\(playerId, sid, ms\)/, 'one write path of its own, because the sample arrives before the tap');
assert.match(server, /UPDATE funnel_sessions SET card_tap_ms = \$2 WHERE session_id = \$1 AND card_tap_ms IS NULL/, 'first value wins and a second tap cannot overwrite it');
assert.match(server, /if \(!Number\.isFinite\(n\) \|\| n < 0 \|\| n > 600000\) return 'rejected';/, 'a bad value is rejected rather than stored');
assert.match(server, /firstGot\.push\('cardTap'\)/, 'and the client is told when it landed, so it stops sending');

console.log('card tap latency: measured from the tap, stored once, per session');
