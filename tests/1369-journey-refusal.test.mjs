/* #1369 the journey guard in enterPlace refused a tap by writing a sentence into the travel panel. enterPlace is also called
   from an invite link and from a crossing, where that panel is not on screen, so the tap did nothing at all.

   The property: a refusal is visible wherever the tap came from. In the panel it stays a line where the player is reading; off
   the panel it is a toast like every other refusal. Fails on 1368. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('async function enterPlace(');
assert.ok(at > 0, 'enterPlace exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
const guard = body.slice(body.indexOf('state.journey && !state._journeyGo'), body.indexOf('state.journey && !state._journeyGo') + 600);

assert.ok(/travel-results/.test(guard), 'the panel still gets its line');
assert.ok(/refuse\(/.test(guard), 'and a tap that did not come from the panel is refused out loud');
assert.ok(/offsetParent === null/.test(guard), 'the test is whether the panel is actually on screen, not whether it exists');

/* the guard still stops the move */
assert.ok(/return false;/.test(guard), 'and still refuses the transition');
