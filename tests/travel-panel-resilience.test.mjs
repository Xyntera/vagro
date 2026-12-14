/* #387 the travel panel could sit on its four skeleton rows for ever. Two awaits ran before anything was drawn and
   neither had an error state: the /cities read, and the lazy world-map chunk import. A read that never settles, or an
   import that fails, left the panel saying "Loading places and live stats..." with no list and no message - and the
   travel list is the only way a player leaves the city they spawned in.
   This test fails on the build that shipped: both awaits are bare there. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const start = app.indexOf('async function renderTravel()');
const body = app.slice(start, start + 4200);
assert.ok(start > 0 && body.length > 1000, 'the travel renderer is the thing under test');

/* the place read cannot hang the panel: it is raced against a timeout and falls back to the built-in city table */
assert.ok(body.includes("const slow = new Promise(res => setTimeout(() => res(null), 8000));"), 'a stalled read has a deadline');
assert.ok(/rows = await Promise\.race\(\[read, slow\]\);/.test(body), 'the read is raced against that deadline');
assert.ok(/if \(!rows \|\| !rows\.length\) \{ liveStats = false; rows = Object\.keys\(CITY_DEFS\)/.test(body),
  'an empty or timed-out read still produces the list, from the city table the build already carries');
/* and a failed map import cannot take the list with it */
assert.ok(/try \{ \(\{ LAND_PATH \} = await loadChunk\(import\('\/worldmap\.js'\)\)\); \} catch/.test(body),
  'the map chunk is awaited inside a catch');
assert.ok(body.includes("if (LAND_PATH) mk('path'"), 'and the map path is drawn only when the outlines arrived');
console.log('travel panel survives a dead read and a dead map: ok');
