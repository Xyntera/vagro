/* Where a player came from. The point of the test is the difference between "nothing said where they came from" and "nobody
   recorded it": on 14 Dec, 382 of 397 unmarked accounts were unclassifiable because a missing Referer header was stored as an
   empty string, which is the same bytes as a row written before the column existed. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { referrerOf } = require('../join-referrer.js');

/* 1. the header wins when it is there, whichever spelling it arrives under */
/* #557 the header is recorded as the site, not as the URL: path and query are dropped so the column cannot hold free text */
assert.equal(referrerOf({ referer: 'https://news.ycombinator.com/' }, { ref: 'https://elsewhere.test/' }, '/api/join'), 'host:news.ycombinator.com');
assert.equal(referrerOf({ referrer: 'https://x.test/p?utm_source=a&q=hello%20world' }, {}, '/api/join'), 'host:x.test');

/* 2. then the client's own document.referrer, then a ?ref= in the join url */
assert.equal(referrerOf({}, { ref: 'https://instagram.com/' }, '/api/join'), 'host:instagram.com');
assert.equal(referrerOf({}, { ref: 'insta-post' }, '/api/join'), 'tag:insta-post');
assert.equal(referrerOf({}, { invite: 'not a code, a sentence' }, '/api/join'), 'none', 'an invite slot carrying a sentence is not an invite');
assert.equal(referrerOf({}, {}, '/api/join?ref=INSTA1'), 'ref:INSTA1');

/* 3. and when nothing says anything, the row records that nothing said anything */
assert.equal(referrerOf({}, {}, '/api/join'), 'none');
assert.equal(referrerOf({ referer: '   ' }, { ref: '' }, '/api/join'), 'none');
assert.equal(referrerOf(undefined, undefined, undefined), 'none', 'a join with no headers at all still records a fact');

/* 4. bounded, so a hostile header cannot grow the row */
assert.equal(referrerOf({ referer: 'https://x.test/' + 'a'.repeat(900) }, {}, '/'), 'host:x.test', 'a hostile path never reaches the row');
assert.ok(referrerOf({ referer: 'https://x.test/' + 'a'.repeat(900) }, {}, '/').length < 300);

/* 5. and the server uses it, rather than keeping its own copy of the rule */
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.match(server, /const referrer = referrerOf\(req\.headers, body, req\.url\)/, 'the join path calls the rule');
assert.match(server, /require\('\.\/join-referrer\.js'\)/, 'and the rule is the module, not an inline expression');
