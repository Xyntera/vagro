/* #1397 a crossing that could not load a city says so.

   abortTransit cleared state.transit, removed the vehicle and awaited loadCity(from); arriveTransit did the same before
   enterPlace(dest). Both then returned early on a failed load, before the line that names the outcome - so the one case where
   nothing was restored was also the only case with nothing on screen: the player stood at the corridor position, on foot, with
   no "Turned back" and no "Welcome", and no way to tell a slow city from a broken one.

   The race is not the failure: a later crossing that won while this load was in flight is a normal outcome and stays silent.
   enterPlace already speaks for its own refusal (a trip in progress), so the arrival path speaks only for the load failure it
   returns false for without a word.

   Fails on 124d939, where both return before saying anything. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '');

const body = (needle) => {
  const at = code.indexOf(needle);
  assert.ok(at > 0, 'found: ' + needle);
  const open = code.indexOf('{', at);
  let depth = 0, i = open;
  for (; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') { depth--; if (!depth) break; }
  }
  return code.slice(open, i + 1);
};

/* the turn-back */
const abort = body('async function abortTransit()');
const load = abort.indexOf('await loadCity(from)');
assert.ok(load > 0, 'the turn-back loads the city it came from');
const say = abort.indexOf("refuse('Could not get you back to '");
assert.ok(say > load, 'a failed load says so, after the load');
assert.ok(say < abort.indexOf('player.x = ax'), 'and before anything pretends the position was restored');
assert.match(abort.slice(say, say + 160), /placeName\(from\)/, 'it names the city it could not get back to');

/* the arrival */
const arrive = body('async function arriveTransit()');
const place = arrive.indexOf('await enterPlace(dest');
assert.ok(place > 0, 'the arrival enters the destination');
const say2 = arrive.indexOf("refuse('Could not reach '");
assert.ok(say2 > place, 'a destination that did not load says so');
assert.ok(say2 < arrive.indexOf('cam.target.set('), 'before the camera is pointed at a place the player is not in');
assert.match(arrive.slice(say2 - 220, say2), /state\.journey && !state\._journeyGo/, 'and it does not double up on the refusal enterPlace already made');

/* the race stays silent: neither early return speaks */
for (const [name, fn] of [['abort', abort], ['arrive', arrive]]) {
  const race = fn.indexOf('|| !player || !worldData) return;');
  assert.ok(race > 0, name + ': the race guard still returns early');
  const line = fn.slice(fn.lastIndexOf('\n', race) + 1, fn.indexOf('\n', race));
  assert.ok(!/refuse|pushToast/.test(line), name + ': a crossing that lost the race says nothing: ' + line.trim());
}

console.log('1397 crossings: a failed load says so and names the place; a lost race stays quiet');
