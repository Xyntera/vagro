/* #1585 THE OKB CHART: a live price and a sparkline for the chain the game actually runs on.

   The hub's token towers read "price unavailable" in production for one reason: /api/hub/prices returned an empty list on every
   chain that is not X Layer, and production runs xlayer-test. OKB is that chain's gas token, so it gets a row from OKX's own public
   market API - the ticker for the price and 24 hourly candles for the shape of the day - and the same rules as every other row on
   that board: a number the source did not return is null, an old number is served as unavailable rather than as live, and the board
   draws nothing it was not given.

   What this pins is the shape of the data and the rule that no number is invented. It does not call OKX: a test that needs the
   network fails on the runner for a reason that has nothing to do with this code. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const client = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');

/* 1. the price and the candles come from the source that owns them */
assert.match(server, /https:\/\/www\.okx\.com' \+ p/, 'the OKX base is one constant, not a URL typed twice');
assert.match(server, /\/api\/v5\/market\/ticker\?instId=OKB-USDT/, 'the price is OKB-USDT from OKX');
assert.match(server, /\/api\/v5\/market\/candles\?instId=OKB-USDT&bar=1H&limit=24/, 'and the sparkline is 24 hourly candles, asked for explicitly');

/* 2. a source that is down costs its own rows, not the board */
assert.match(server, /okx\('\/api\/v5\/market\/ticker\?instId=OKB-USDT'\)\.catch\(\(\) => null\)/, 'a failed ticker is null, not a throw');
assert.match(server, /okx\('\/api\/v5\/market\/candles\?instId=OKB-USDT&bar=1H&limit=24'\)\.catch\(\(\) => null\)/, 'and a failed candle fetch is null too');
assert.match(server, /J\('https:\/\/api\.montramarkets\.xyz\/api\/config'\)\.catch\(\(\) => null\)/,
  'the X Layer sources no longer take the whole board down when one of them is unreachable (on X Layer, X Layer is)');

/* 3. no invented number: the price is only a price when the source returned one */
assert.match(server, /const okLast = ok0 && Number\(ok0\.last\) > 0 \? Number\(ok0\.last\) : null;/, 'a missing or zero price is null');
assert.match(server, /okSpark && okSpark\.length > 1 \? okSpark : null/, 'and a sparkline needs more than one point to be one');
assert.match(server, /\.reverse\(\)\.slice\(-24\)/, 'the closes are oldest-first and capped at 24, so a longer answer cannot become a different chart');

/* 4. an old price is served as unavailable, sparkline included */
assert.match(server, /change24hPct: null, at: null, spark: null \}\)\)/, 'the stale path nulls the sparkline with the rest of the row');

/* 5. the tower exists, and the board draws only what it was given */
assert.match(client, /\['OKB', 'OKB \\u00b7 X Layer gas', '#ffb347', 3\.35\]/, 'OKB has its own tower on the token ring');
assert.match(client, /if \(Array\.isArray\(row\.spark\) && row\.spark\.length > 1\) \{/, 'the sparkline is drawn only from real data with two or more points');
assert.match(client, /const sp = row\.spark\.slice\(-24\)/, 'and it is capped in the client too, so a longer answer cannot stretch the chart');
assert.match(client, /row\.spark\.length \+ ':' \+ row\.spark\[0\]/, 'a new sparkline repaints the board (it is part of the signature)');
assert.ok(!/spark: \[[0-9]/.test(client), 'the client holds no hard-coded series');

/* 6. AN ABSENT VALUE IS NOT A LINE OF TEXT. "mc unavailable" was the whole content of a large grey centred line, and on a board face
   it made a working board read as broken. It is gone from both branches - the priced board and the unpriced one - and it is not
   replaced by a dash or a dash-and-label. */
assert.ok(!/fillText\([^)]*mc unavailable/.test(client), 'the board draws no "mc unavailable" line');
assert.match(client, /const mt = fmtM\(row\.mcUsd\); if \(mt\) \{/, 'a market cap is drawn only when there is one');
assert.ok(!/fillText\('[-\u2014]+'/.test(client), 'and its absence is not filled with a dash');

console.log('1585 OKB chart: ok');
