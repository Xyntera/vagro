/* #1510 THE CITY IS THE SERVER'S TO CHANGE, AND THE TRAVEL PANEL USED TO CHANGE IT ALONE.

   Tapping a place in the Travel panel switched the world locally and told the server nothing. Since the ping began refusing a city
   change without a token (#1508) that left the player frozen server-side: every ping refused with `at` still naming the city they
   left, no distance, no goals, and collects refused with wrong-city - while the world looked fine locally. Reproduced on the live
   build on 29 Dec at 19:00: tap Amsterdam, the HUD reads Amsterdam, and the next ping answers
   {"positionAccepted":false,"at":{"city":"mumbai",...}}.

   This pins the order that makes it impossible: ask the server for the journey, wait the wait IT gives, send the ping that carries
   the token, and only then load the city. A source pin cannot prove the request succeeds; it can prove no path skips it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const enterAt = app.indexOf('async function enterPlace(');
assert.ok(enterAt > 0, 'enterPlace is still the one action that changes the city');
const enter = app.slice(enterAt, app.indexOf('\n}', enterAt));

const journeyCall = enter.indexOf('await beginJourney(');
const loadCall = enter.indexOf('await loadCity(');
assert.ok(journeyCall > 0, 'entering a place asks the server for the journey');
assert.ok(loadCall > 0, 'and still loads the city');
assert.ok(journeyCall < loadCall, 'the journey is asked for BEFORE the city is loaded, not after it');
assert.match(enter, /if \(!ok\) \{ setPanel\('none'\); return false; \}/, 'a refused journey stops the tap instead of loading anyway');

const fnAt = app.indexOf('async function beginJourney(');
assert.ok(fnAt > 0, 'beginJourney exists');
const fn = app.slice(fnAt, app.indexOf('\n}', fnAt));
assert.match(fn, /post\('\/api\/travel', \{ playerId: acc\.playerId, to \}\)/, 'it books the journey with the server');
assert.match(fn, /travel: token/, 'and the ping that changes the city carries the token');
assert.match(fn, /journeySeconds/, 'the wait shown is the one the server gave, not one of our own');
assert.match(fn, /stillTravelling/, 'and a refusal that is still travelling is retried rather than reported as a failure');
assert.ok(!/state\.city = /.test(fn), 'nothing in the journey writes the city itself: the ping does that, on the server');
