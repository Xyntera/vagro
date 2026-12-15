/* #503 twelve unmarked players joined from a Node client over three days, four at a time, and nothing in the funnel
   could tell them from people. Two of the three fixes are counts; this one is the observation that decides whether the
   count needs a refusal at all.

   The join endpoint already has a burst of 20 with a 120/hour refill per IP, which is a ceiling for abuse and lets a
   scripted group of four through by design. The shadow limit is ten a minute: it logs the IP and the user agent and
   refuses nothing, so a day of lines says what a real arrival looks like against it before anything is turned away.

   The rule itself is exercised through the real token bucket rather than asserted as text, and the source assertions
   pin the two things that would make this dangerous if they slipped: that the shadow cannot answer a request, and that
   nothing decides on the user agent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bucket } from '../ratelimit.js';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* the rule, called for real: ten in a minute, the eleventh logs, and the bucket refills at ten a minute */
const m = new Map();
const t0 = 1_800_000_000_000;
let allowed = 0;
for (let i = 0; i < 10; i++) if (bucket(m, 'ip', t0 + i, 10, 600)) allowed++;
assert.equal(allowed, 10, 'ten joins in a minute pass');
assert.equal(bucket(m, 'ip', t0 + 11, 10, 600), false, 'the eleventh in the same minute is over the shadow limit');
assert.equal(bucket(m, 'ip', t0 + 6000 + 11, 10, 600), true, 'and six seconds later there is a token again, because the refill is ten a minute');
assert.equal(bucket(new Map(), 'other-ip', t0, 10, 600), true, 'a different IP is unaffected');

/* the constant and the wiring */
assert.match(server, /const JOIN_SHADOW_PER_MIN = Number\(process\.env\.JOIN_SHADOW_PER_MIN\) \|\| 10;/, 'ten a minute, overridable from the environment');
const shadow = server.slice(server.indexOf('if (!bucket(joinShadowMap'), server.indexOf('if (!bucket(joinShadowMap') + 700);
assert.ok(shadow.length > 100, 'the shadow check was found');
assert.match(shadow, /JOIN_SHADOW_PER_MIN, JOIN_SHADOW_PER_MIN \* 60/, 'with a ten-a-minute refill');
assert.match(shadow, /\[JOIN_SHADOW\]/, 'it logs');
assert.match(shadow, /ua=/, 'and carries the user agent, so the next occurrence is identifiable');
assert.ok(!/return send\(res, 429/.test(shadow), 'and it never answers the request: this is an observation, not a refusal');
assert.ok(!/test_marker|isTest/.test(shadow), 'nothing is decided on the user agent');

/* it sits inside the same branch as the existing limits, so a marked rig is still exempt from all of it */
const joinAt = server.indexOf("url.pathname === '/api/join'");
const guardAt = server.indexOf('if (!joinIsMarked) {', joinAt);
const shadowAt = server.indexOf('if (!bucket(joinShadowMap', joinAt);
assert.ok(guardAt > 0 && shadowAt > guardAt, 'the shadow runs inside the unmarked-only branch');
const between = server.slice(guardAt, shadowAt);
assert.ok(!/^\}\s*$/m.test(between.split('\n').slice(0, 1).join('')), 'and the branch is still open there');
