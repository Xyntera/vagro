/* Why a join looked automated, recorded and not acted on. Main, 6:22pm: mark, do not block, and store which rule matched so
   the accounts it touched can be found and unmarked if the rule turns out to be wrong. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { suspectReason } = require('../join-suspect.js');

/* the four joins measured at 18:40 today: user agent "node", no browser headers, none marked */
assert.equal(suspectReason({}, 'node'), 'ua:node');
assert.equal(suspectReason({ 'user-agent': 'node' }), 'ua:node');
assert.equal(suspectReason({}, 'curl/7.81.0'), 'ua:curl');
assert.equal(suspectReason({}, 'python-requests/2.31.0'), 'ua:python');
assert.equal(suspectReason({}, ''), 'ua:empty');
/* a real phone browser is not accused */
assert.equal(suspectReason({ 'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) Chrome/158 Mobile Safari/537.36', 'accept-language': 'en-GB', 'sec-fetch-mode': 'navigate' }, undefined), null);
/* but an innocent-looking UA with no browser headers is */
assert.equal(suspectReason({ 'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) Chrome/158 Mobile Safari/537.36' }, undefined), 'no-browser-headers');

/* the server stores it, and does not use it as a test marker - the exemption from the join limit stays with the keyed marker */
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.match(server, /ALTER TABLE players ADD COLUMN IF NOT EXISTS join_suspect text/, 'the column exists');
/* #598 the join now asks a wider question than the UA alone: the same call, with the timezone and the generated name in hand */
assert.match(server, /store\.setJoinSuspect\(player\.id, joinIsMarked \? null : automationReason\(req\.headers, \{ ua, tz: player\.tzOffset, name: player\.name \}\)\)/, 'and is written from the join path, only for unmarked joins');
assert.match(server, /const joinIsMarked = markerFor\(/, 'the keyed marker still decides the exemption');
assert.ok(!/isTest = .*join_suspect/.test(server), 'and the suspect flag never grants the exemption');
