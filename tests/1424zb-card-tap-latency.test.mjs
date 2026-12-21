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
assert.match(app, /cardTapMs: typeof state\._cardTapMs === 'number' \? state\._cardTapMs : null/, 'the load sample carries it');

/* the server stores it on the session row, in the one write path that already holds the load */
assert.match(server, /ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS card_tap_ms int/, 'the column exists');
assert.match(server, /async loadMark\(playerId, sid, city, ms, tapMs, src, cardMs\)/, 'loadMark takes it');
assert.match(server, /INSERT INTO funnel_sessions \(session_id, player_id, city, load_ms, load_tap_ms, load_tap_source, card_tap_ms\)/, 'and writes it with the sample');
assert.match(server, /clamp\(cardMs\)/, 'through the same clamp as every other duration, so a bad value cannot enter the table');
assert.match(server, /card_tap_ms = COALESCE\(funnel_sessions\.card_tap_ms, EXCLUDED\.card_tap_ms\)/, 'first sample wins, like the rest of the row');

console.log('card tap latency: measured from the tap, stored once, per session');
