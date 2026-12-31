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
/* #1585 the branch grew a refusal: a stopped tap used to close the panel and say nothing, so the rule it pins is that the tap
   STOPS before loadCity - the reason reaching the player is pinned in tests/1585-a-refused-journey-says-why.test.mjs. */
assert.match(enter, /if \(!ok\) \{ setPanel\('none'\); if \(journeyRefusal\) refuse\(journeyRefusal\); return false; \}/,
  'a refused journey stops the tap instead of loading anyway, and says why');
assert.ok(enter.indexOf("if (!ok)") < enter.indexOf('await loadCity(id)'), 'and it stops before the city is loaded');

const fnAt = app.indexOf('async function beginJourney(');
assert.ok(fnAt > 0, 'beginJourney exists');
const fn = app.slice(fnAt, app.indexOf('\n}', fnAt));
assert.match(fn, /post\('\/api\/travel', \{ playerId: acc\.playerId, to \}\)/, 'it books the journey with the server');
assert.match(fn, /travel: token/, 'and the ping that changes the city carries the token');
assert.match(fn, /journeySeconds/, 'the wait shown is the one the server gave, not one of our own');
assert.match(fn, /stillTravelling/, 'and a refusal that is still travelling is retried rather than reported as a failure');
assert.ok(!/state\.city = /.test(fn), 'nothing in the journey writes the city itself: the ping does that, on the server');

/* #1510 THE REPAIR HALF: A CLIENT THAT WAS ALREADY DIVERGED HAS TO COME BACK. The fix above stops new divergence; it does not help a
   player who travelled before it shipped, and they are the case that matters - the HUD said Amsterdam while the server held Mumbai, and
   the next ping was refused. The join reply is the authority, and a stored `lk.lastCity` that disagrees with it is stale. */
const adoptAt = app.indexOf('function adoptServerCity(');
assert.ok(adoptAt > 0, 'adoptServerCity exists');
const adopt = app.slice(adoptAt, app.indexOf('\n}', adoptAt));
assert.match(adopt, /state\.city = id/, 'it writes the city');
assert.match(adopt, /localStorage\.setItem\('lk\.lastCity', id\)/, 'and it overwrites the stored hint rather than leaving a value that disagrees');
assert.ok(!/getItem\('lk\.lastCity'\)/.test(adopt), 'it never reads the stored value to decide where the player is');

const joins = app.split('\n').filter((l) => l.includes("await api('/join'"));
assert.equal(joins.length, 2, 'there are two join paths - the ordinary one and the recovery one - and both are checked: ' + joins.length);
const adoptCalls = app.split('\n').filter((l) => l.includes('adoptServerCity(') && !/^function adoptServerCity/.test(l));
/* three call sites now: the ordinary join, the recovery join, and the refusal handler that repairs a client the server disagrees with */
assert.equal(adoptCalls.length, 3, 'both joins and the ping refusal adopt the city the server reports: ' + adoptCalls.length);

/* the hint is still allowed to choose which world to BUILD first - that is a prebuild, not a claim about where the player is */
const landingAt = app.indexOf('function landingCity(');
const landing = app.slice(landingAt, app.indexOf('\n}', landingAt));
assert.match(landing, /lk\.lastCity/, 'the hint is still used to pick the world to build');
assert.ok(!/state\.city = /.test(landing), 'and it does not write the city itself');

/* #1510 AND THE PING'S OWN ANSWER REPAIRS IT. A refusal that names a different city is the server saying where the player actually is.
   The client used to skip that case unconditionally, which was right for an arrival ping (the server's point belongs to the city being
   left) and wrong for everything else - it left a diverged client diverged for ever. The arrival case is now excluded by the flag
   beginJourney sets around its own ping, and any other disagreement adopts the server's city. */
const refuseAt = app.indexOf("if (pr && pr.positionAccepted === false)");
assert.ok(refuseAt > 0, 'the refusal handler exists');
/* #1400 read a function, not a window: the block ends at the next statement that closes it, not at a guessed length */
const refuseEnd = app.indexOf('if (g === state._cityGen && c === state.city)', refuseAt);
assert.ok(refuseEnd > refuseAt, 'the refusal block ends where the next one begins');
const refuse = app.slice(refuseAt, refuseEnd);
assert.match(refuse, /if \(state\._journeyPing\) return;/, 'the arrival ping is still excluded from the repair');
assert.match(refuse, /adoptServerCity\(at\.city\)/, 'and every other disagreement adopts the city the server reports');
const journeyFn = app.slice(app.indexOf('async function beginJourney('), app.indexOf('\n}', app.indexOf('async function beginJourney(')));
assert.match(journeyFn, /state\._journeyPing = true/, 'beginJourney marks its own ping');
assert.match(journeyFn, /_journeyPing = false/, 'and clears the mark');
