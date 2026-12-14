/* Where a player came from. The point of the test is the difference between "nothing said where they came from" and "nobody
   recorded it": on 14 Dec, 382 of 397 unmarked accounts were unclassifiable because a missing Referer header was stored as an
   empty string, which is the same bytes as a row written before the column existed. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { referrerOf } = require('../join-referrer.js');

/* 1. the header wins when it is there, whichever spelling it arrives under */
assert.equal(referrerOf({ referer: 'https://news.ycombinator.com/' }, { ref: 'https://elsewhere.test/' }, '/api/join'), 'https://news.ycombinator.com/');
assert.equal(referrerOf({ referrer: 'https://x.test/p' }, {}, '/api/join'), 'https://x.test/p');

/* 2. then the client's own document.referrer, then a ?ref= in the join url */
assert.equal(referrerOf({}, { ref: 'https://instagram.com/' }, '/api/join'), 'https://instagram.com/');
assert.equal(referrerOf({}, {}, '/api/join?ref=insta'), 'ref:insta');

/* 3. and when nothing says anything, the row records that nothing said anything */
assert.equal(referrerOf({}, {}, '/api/join'), 'none');
assert.equal(referrerOf({ referer: '   ' }, { ref: '' }, '/api/join'), 'none');
assert.equal(referrerOf(undefined, undefined, undefined), 'none', 'a join with no headers at all still records a fact');

/* 4. bounded, so a hostile header cannot grow the row */
assert.equal(referrerOf({ referer: 'https://x.test/' + 'a'.repeat(900) }, {}, '/').length, 300);

/* 5. and the server uses it, rather than keeping its own copy of the rule */
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.match(server, /const referrer = referrerOf\(req\.headers, body, req\.url\)/, 'the join path calls the rule');
assert.match(server, /require\('\.\/join-referrer\.js'\)/, 'and the rule is the module, not an inline expression');
