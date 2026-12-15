/* #514 the fallback's clock is bounded: it counts only while the player is in a walkable play state, it restarts when they
   come back to one, and a city change gives them a fresh 15 seconds instead of the clock that was already past the mark.

   Measured on the build before this: the interval was cleared in exactly two places, when the fallback died and when the
   nudge appeared. A player who armed it and then opened a menu, a ride, a flight or a seat kept a 1 Hz timer calling
   syncFirstGoal, and _fgT0 was never reset on travel, so the nudge could fire on landing in a new city on the old clock.

   These are source pins because the block lives in the frame loop, which no test can walk; the behaviour they describe is
   the four lines below, and each pin fails if its line goes away. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the park block exists, and it is the only thing that clears the tick outside the dead branch and the fire */
const parkAt = src.indexOf('const parked =');
assert.ok(parkAt > 0, 'the park condition exists in the frame loop');
const parkLine = src.slice(parkAt, parkAt + 900);   /* the condition wraps onto a second line, so the block is the unit */
for (const c of ['lk-riding', 'lk-flying', 'lk-sitting', 'lk-swimming']) assert.ok(parkLine.includes(c), 'parked covers ' + c);
assert.match(parkLine, /state\.panel !== 'none'/, 'parked covers a panel');
assert.match(parkLine, /!!state\.journey/, 'parked covers the journey overlay');
assert.match(parkLine, /!!state\.transit/, 'parked covers a crossing or a flight');
assert.match(parkLine, /state\.stage !== 'play'/, 'parked covers every stage that is not play');

const clears = src.split('\n').find(l => l.includes('if (parked) {'));
assert.ok(clears, 'the park branch exists');
assert.match(clears, /clearInterval\(state\._fgTick\); state\._fgTick = 0;/, 'parking stops the 1 Hz timer');
assert.match(clears, /state\._fgT0 = null;/, 'and drops the armed timestamp, so the clock restarts rather than resumes');

const rearms = src.split('\n').find(l => l.includes("else if (state._fgT0 == null && state._moved"));
assert.ok(rearms, 'the re-arm branch exists');
assert.match(rearms, /_fgTickStart\(\)/, 'coming back to a walkable state starts the clock again');
assert.match(rearms, /!state\._gemNudge && !state\._fgStamp && !\(state\._collected \|\| 0\)/, 'and only for a player the fallback can still speak to');

/* a city change resets the clock, so the 15 s are 15 s in the city the player is in */
const cityLine = src.split('\n').find(l => l.includes('state._fgCitySeen !== state.city'));
assert.ok(cityLine, 'a city change is noticed');
assert.match(cityLine, /state\._fgT0 = null/, 'and resets the armed clock');

/* #514 the starter is idempotent. This is the one invariant nothing walked: call it twice against a fake state and it
   must leave one handle, because a second interval is a second reader on the same timestamp and a nudge that fires twice. */
const body = (src.match(/function _fgTickStart\(\) \{[\s\S]*?\n\}/) || [])[0];
assert.ok(body, 'the starter can be lifted out of the file for a behavioural check');
const calls = [];
const state = {};
const fakeSetInterval = (fn, ms) => { calls.push(ms); return calls.length; };
const starter = new Function('state', '_fgCount', 'setInterval', 'syncFirstGoal', 'return (' + body + ')')(state, () => {}, fakeSetInterval, () => {});
starter();
starter();
assert.equal(calls.length, 1, 'two calls create one interval, found ' + calls.length);
assert.equal(calls[0], 1000, 'and it is the 1 s clock');
assert.equal(state._fgTick, 1, 'the handle is kept on the state');
console.log('fg clock bounds: ok');
