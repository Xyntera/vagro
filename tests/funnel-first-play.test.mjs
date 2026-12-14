/* #385 the funnel has never measured a cold arrival's wait after the tap. The city-load sample cannot: on a cold arrival
   startPrebuild() creates the load's mark at page load, before any tap exists, so its tap fields are null by construction
   and loadMark drops the sample as unusable. This adds the number that can be taken: from the session's tap clock to the
   first frame the player can move, stored once per session like the other first-touch times.
   This test fails on the build that shipped, where nothing records first_play_ms. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* taken at the first frame the player can move, inside the reveal, not on the join or the tap */
const reveal = app.slice(app.indexOf('if (state._cityReveal && state._cityReveal === cityLoadGen)'), app.indexOf('state._cityBusy = false;'));
assert.ok(reveal.length > 100, 'the reveal block is the reveal block, not the whole file');
assert.ok(reveal.includes("try { touch('_firstPlayMs'); }"), 'the sample is taken in the reveal, at the first playable frame');
assert.ok(reveal.indexOf("touch('_firstPlayMs')") > reveal.indexOf('mark.tPlay = performance.now()'), 'and after the frame time it is measured against');

/* it rides the existing first-touch payload, once per session */
assert.ok(app.includes('if (state._firstPlayMs != null && !got.firstPlayMs) out.firstPlayMs = state._firstPlayMs;'),
  'the sample is sent in the first-touch payload');
assert.ok(app.includes('if (state._sessionT0 == null) return null;'), 'and the clock is the tap and only the tap, with no fallback');

/* the server stores it once, in its own column, and only for a key it knows */
assert.ok(server.includes('ADD COLUMN IF NOT EXISTS first_play_ms int'), 'the column exists');
assert.ok(server.includes('first_stamp_ms: 1, first_play_ms: 1'), 'the write path accepts the key');
assert.ok(server.includes("store.funnelMark(player.id, sid, 'first_play_ms', body.first.firstPlayMs, body.city)"),
  'the ping stores it');
/* it is a funnel column, not a profile field: no progress clock write for this one */
assert.ok(!/firstPlayMs[\s\S]{0,200}markProgressClock/.test(server), 'and it does not touch the progress clock');
console.log('first playable frame: ok');
