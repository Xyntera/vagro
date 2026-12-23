/* Dec 14: the join cap was a fixed sixty per hour per IP, which refuses a crowd behind one carrier address rather than an
   abuser. It is a token bucket now - a burst for a group arriving together, a refill rate for a sustained abuser - and
   marked rig/QA accounts are exempt so a load test can never be refused by the guard it is testing. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bucket } from '../ratelimit.js';

const map = new Map();
const t0 = 1_000_000;
/* the burst covers a group arriving at once */
for (let i = 0; i < 20; i++) assert.equal(bucket(map, '1.2.3.4', t0 + i, 20, 120), true, 'burst call ' + i + ' is allowed');
assert.equal(bucket(map, '1.2.3.4', t0 + 20, 20, 120), false, 'the burst is spent, the next call is refused');

/* the refill is what a sustained abuser is held to: 120 an hour is one every 30 s */
assert.equal(bucket(map, '1.2.3.4', t0 + 29_000, 20, 120), false, 'still under a token 29 s later');
assert.equal(bucket(map, '1.2.3.4', t0 + 31_000, 20, 120), true, 'one token is back after 31 s');

/* a different address has its own budget */
assert.equal(bucket(map, '5.6.7.8', t0 + 31_000, 20, 120), true, 'another address is unaffected');

/* the map cannot grow without bound */
const flood = new Map();
for (let i = 0; i < 25_000; i++) bucket(flood, 'k' + i, t0 + i, 20, 120);
assert.ok(flood.size <= 20_000, 'the bucket map stays bounded, was ' + flood.size);

/* the join route uses it, exempts marked accounts, and says so when it refuses */
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.ok(/bucket\(joinBucketMap, clientIp\(req\), Date\.now\(\), JOIN_BURST, JOIN_PER_HOUR\)/.test(server), 'the join route uses the bucket');
assert.ok(/const joinIsMarked = markerFor\(req\.headers\['x-vagro-test'\], joinUa, req\.headers\['x-vagro-rig-key'\], process\.env\.VAGRO_RIG_KEY\)\.isTest/.test(server), 'marked accounts are detected before the limit, and only with the server key');
assert.ok(/if \(!joinIsMarked\) \{/.test(server), 'and the limit only applies to unmarked ones');
assert.ok(/\[JOIN_REFUSED\] reason=global-ceiling/.test(server), 'the global ceiling logs loudly when it trips');
assert.ok(/\[JOIN_REFUSED\] reason=ip-bucket/.test(server), 'the bucket logs when it refuses');
/* #1451 the payload moved into a shared body both statuses spread; what this pins is that refusals are on it */
assert.ok(/rejects, joinRefused,/.test(server), 'refusals are visible on the health endpoint');
assert.ok(!/hit\(joinRate, clientIp\(req\), Date\.now\(\), 3600000, 60\)/.test(server), 'the fixed sixty-per-hour cap is gone');
