/* #371 the load sample has to reach the database, or the returning player's number dies with the tab. It rides the
   authenticated ping: no new door, nothing awaited in front of the player, and the tap source travels with it so the funnel
   can read `input` and drop machines by construction. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');

/* client: the sample is kept and sent once, on the ping's existing first-touch channel */
assert.ok(/const next = \{ city: mark\.id, ms: Math\.round\(mark\.tPlay - mark\.t0\), tapMs:/.test(app), 'the client builds the sample');
assert.ok(/state\._loadSample = next;/.test(app), 'and keeps it');
assert.ok(/if \(state\._loadSample && !got\.load && state\._loadSampleUsable !== false\) out\.load = state\._loadSample;/.test(app), 'and sends it on the next ping, once - #1462ae a sample with no usable source is not sent at all, because the server answers rejected and the client counts that as handled');
assert.ok(app.indexOf('const next = { city') > app.indexOf('(window.__cityLoadSamples = window.__cityLoadSamples || []).push'), 'it is set after the sample is pushed, never before');

/* server: one row per session, first sample only, and only for a known tap source */
assert.ok(/ALTER TABLE funnel_sessions ADD COLUMN IF NOT EXISTS load_ms int, ADD COLUMN IF NOT EXISTS load_tap_ms int, ADD COLUMN IF NOT EXISTS load_tap_source text/.test(server), 'the columns exist');
assert.ok(/async loadMark\(playerId, sid, city, ms, tapMs, src(, \w+)?\)/.test(server), 'the store has one write path for it, and every measurement rides it rather than opening a second');
assert.ok(/\['input', 'input-late', 'synthetic', 'boot-replay'\]\.includes\(src\)/.test(server), 'only a known source is stored, and #474 added input-late to that set');
assert.ok(/WHERE funnel_sessions\.load_ms IS NULL/.test(server), 'the first sample of the session wins');
assert.ok(/firstGot\.push\('load'\)/.test(server), 'the client is told when the write resolved');
/* #373 the ack is conclusive, not success-only: a duplicate or an unusable source must stop the retry too, or the client
   re-sends on every ping for the life of the page, and a lost ack loses the number as well as costing work */
assert.ok(/return r\.rowCount > 0 \? 'stored' : 'already';/.test(server), 'a duplicate is an outcome, not a failure');
assert.ok(/if \(a === null\) return 'rejected';/.test(server), 'an unusable value is rejected, not retried');
assert.ok(/if \(!\['input', 'input-late', 'synthetic', 'boot-replay'\]\.includes\(src\)\) return 'rejected';/.test(server), 'an unusable source is rejected, not retried, and #474 added input-late to the accepted set');
assert.ok(/if \(st\) firstGot\.push\('load'\);/.test(server), 'and every conclusive outcome is acked');
/* #373 the client keeps the first usable sample: a travel load has no tap and must not overwrite a good one */
assert.ok(/const usable = next\.tapSource === 'input'/.test(app), 'the client knows which samples are usable');
assert.ok(/if \(!state\._loadSample \|\| \(usable && !state\._loadSampleUsable\)\)/.test(app), 'and never replaces a usable sample with an unusable one');
assert.ok(/const st = await store\.loadMark\(/.test(server), 'the ping awaits the write before echoing it, like the other first-touch keys');
assert.ok(/body\.first\.load/.test(server), 'the server reads it from the first-touch payload the client sends, not from the top level');
/* #1668 the development store no longer refuses every sample: it records it, with the same first-wins rule and the same
   sanitiser. The behaviour is proved by tests/1668-the-boot-timeline.test.mjs, which drives a real ping and reads the sample
   back out of the data file; this line only keeps the store from losing that write path. */
assert.ok(/async loadMark\(playerId, sid, city, ms, tapMs, src, split\)/.test(server), 'the development store answers too, and records the sample instead of refusing it');

/* the reading rule is written where the query is described */
assert.ok(/Read `load_tap_source = 'input'` by default/.test(doc), 'the funnel says which taps count');
assert.ok(/different numbers from `first_move_ms`/.test(doc), 'and that it is not first_move_ms');
