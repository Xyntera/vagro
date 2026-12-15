/* #516 an invite link is the one arrival signal that is a deliberate act, so it is the one that must not be overwritten.

   The failure this pins: a player opens https://www.vagro.xyz/play?ref=abc from a chat app and the browser sends a Referer
   for whatever page the link was opened through. Before this change the header won, so the row recorded the site and the
   invite measured nothing - which is the "share button that produces a link nobody can attribute" this was written to
   avoid. The code now travels in its own field (body.invite), read from location.search when the page LOADS and kept,
   because the app rewrites the URL before a player gets round to joining. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { referrerOf } = require('../join-referrer.js');

/* 1. the code survives a Referer: this is the whole point of the change */
assert.equal(referrerOf({ referer: 'https://loxleyswap.com/' }, { invite: 'abc123' }, '/join'), 'ref:ABC123',
  'an invite code beats a Referer header');
assert.equal(referrerOf({ referrer: 'https://news.ycombinator.com/' }, { invite: 'abc123', ref: 'https://instagram.com/' }, '/join'), 'ref:ABC123',
  'and it beats the client document.referrer too');

/* 2. the stored shape is the same one the ?ref= branch already writes, so the funnel query does not care which door it came through */
assert.equal(referrerOf({}, {}, '/join?ref=INSTA1'), 'ref:INSTA1');
assert.equal(referrerOf({}, { invite: 'INSTA1' }, '/join'), referrerOf({}, {}, '/join?ref=INSTA1'));

/* 3. with no invite, nothing else changes: header, then document.referrer, then the join url, then the fact that nothing said */
assert.equal(referrerOf({ referer: 'https://news.ycombinator.com/' }, { ref: 'https://elsewhere.test/', invite: '' }, '/join'), 'host:news.ycombinator.com');
assert.equal(referrerOf({}, { ref: 'https://instagram.com/' }, '/join'), 'host:instagram.com');
assert.equal(referrerOf({}, {}, '/join'), 'none');
assert.equal(referrerOf(undefined, undefined, undefined), 'none');

/* 4. bounded, so a hostile code cannot grow the row */
assert.equal(referrerOf({}, { invite: 'a'.repeat(900) }, '/join'), 'none', 'a 900-character invite is not a code and never reaches the row');

/* 5. the client reads the code when the page LOADS and keeps it, rather than reading it at join time */
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /function inviteRefCapture\(\)/, 'there is one capture function');
assert.match(app, /location\.search/, 'it reads the query string');
assert.match(app, /sessionStorage\.setItem\('vagro_invite'/, 'and keeps the code where a reload cannot lose it');
assert.match(app, /^inviteRefCapture\(\);$/m, 'it runs at module load, not inside join()');
const joinCalls = app.split('\n').filter(l => l.includes("api('/join', { method: 'POST'"));
assert.equal(joinCalls.length, 2, 'there are two joins that create a player: the card, and the recovery join behind it');
for (const l of joinCalls) assert.match(l, /invite: _inviteLinkCode \|\| ''/, 'each carries the invite link code in its own field (#563): ' + l.trim().slice(0, 90));

/* 6. the capture is not inside join(): a player who lands, plays for a minute and then joins must still attribute */
const joinFnAt = app.indexOf('async function join(');
assert.ok(joinFnAt > 0);
assert.ok(!app.slice(joinFnAt, joinFnAt + 1500).includes('inviteRefCapture()'), 'the capture does not happen at join time');
console.log('invite attribution: ok');
