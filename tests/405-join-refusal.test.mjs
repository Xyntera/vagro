/* #405 /join answers 400 for four different things - no name, a name the word filter or the contact-info check rejects, an
   unknown district, a missing adult tick - and all four fell into the silent local session, while only the 429 showed the
   refusal. The fix is the class of answer, so the test is on the class: every 4xx is a refusal, and a network failure
   (which carries no status) still keeps the world. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isJoinRefusal } from '../public/joinrefusal.js';

for (const st of [400, 401, 403, 404, 409, 422, 429, 499]) assert.equal(isJoinRefusal(st), true, st + ' is a refusal');
for (const st of [undefined, null, 0, 200, 204, 301, 500, 502, 503, '429', NaN]) assert.equal(isJoinRefusal(st), false, st + ' is not a refusal');

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const catchAt = app.indexOf('a refused join is not a session');
assert.ok(catchAt > 0, 'the join catch block was found');
const window = app.slice(catchAt, catchAt + 1400);
assert.ok(/isJoinRefusal\(err && err\.status\)/.test(window), 'the join catch decides on the class of answer, not on 429 alone');
assert.ok(!/err\.status === 429\)\s*\{\s*\n\s*state\.apiDown = false;\s*\n\s*showJoinRefusal/.test(window), 'and 429 is no longer the only status that shows the refusal');
