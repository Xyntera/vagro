/* #1426 a daily goal is only offered where it can be finished.

   The gap this closes: `goalOffered()` tested exactly one precondition - chat needs two players - and returned true for
   everything else. Two cities, `bogotadowntown` and `lagosisland`, have no landmark (`LANDMARK_NAMES` covers 38 of the 40
   cities in `CITY_DEFS`), and `missionStep()` already refuses to point at a stamp there (#184, a label-only district has no spire
   to chase). So the mission pill was right while the daily line could still say "Stamp a landmark" in a place that has none, and
   the day could never close.

   The property is #1338's, one goal further: the offered set, the completable set and the counted set are one set. Fails on the
   build before the fix, which is the point of it.

   READ THIS BEFORE CHASING A RED: the test pins the whole offered set on purpose, so it also fails when another goal's rule
   changes - a red here does not always mean the stamp rule broke. The property is worth that price, but the first thing to check
   is which assertion failed: the stamp one, or the pin on the rest of the set. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const GOALS = [['collect', 'Collect 5 items', 5], ['stamp', 'Stamp a landmark', 1], ['chat', 'Say hello in chat', 1], ['city', 'Visit 2 cities', 2], ['route', 'Travel 400 m on a vehicle', 400]];

/* the two functions as shipped, run against a world we control */
function offeredIn(city, online, landmarks) {
  const a = app.slice(app.indexOf('function goalOffered('));
  const b = app.slice(app.indexOf('function goalsOffered('), app.indexOf('function goalsOffered(') + 160);
  const src = a.slice(0, a.indexOf('\n}') + 2) + '\n' + b.slice(0, b.indexOf('}') + 1);
  const state = { _online: online, city };
  return new Function('GOALS', 'state', 'LANDMARK_NAMES', src + '\nreturn goalsOffered();')(GOALS, state, landmarks).map(g => g[0]);
}

const LM = { mumbai: 'Gateway of India (Mumbai)', delhi: 'India Gate (New Delhi)' };

/* a city with a landmark: the stamp is offered, as before */
assert.ok(offeredIn('mumbai', 1, LM).includes('stamp'), 'a city with a landmark offers the stamp');

/* a label-only district: no spire exists, so the day cannot ask for one */
assert.ok(!offeredIn('lagosisland', 1, LM).includes('stamp'), 'a district with no landmark does not offer the stamp');
assert.ok(!offeredIn('bogotadowntown', 1, LM).includes('stamp'), 'and neither does the other one');

/* the hub is special: it has a spire and is not in LANDMARK_NAMES */
assert.ok(offeredIn('elysiumhub', 1, LM).includes('stamp'), 'the hub keeps its stamp goal');

/* and nothing else about the set moves */
assert.deepEqual(offeredIn('lagosisland', 1, LM), ['collect', 'chat'].filter(x => x !== 'chat').concat(['city', 'route']), 'the rest of the set is unchanged in a district');
assert.deepEqual(offeredIn('mumbai', 2, LM), ['collect', 'stamp', 'chat', 'city', 'route'], 'and unchanged in a city with company');

console.log('1426 stamp reachability: the offered set only asks for a stamp where a landmark exists');
