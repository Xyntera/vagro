/* #1426 removed the stamp from the offered set in the two label-only districts (bogotadowntown, lagosisland), because
   `missionStep()` refuses to point at a spire there (#184) and the day could then ask for something the city cannot show.

   #1524 SUPERSEDED THE HIDING, NOT THE REACHABILITY. The set is the server's now (#1521), and the server's stamp route accepts
   a stamp in any known city the player is standing in - it checks the city and a 30-minute arrival window, never a landmark -
   so the goal is reachable in a label-only district; what was missing was the client's guidance to the spire, which #184 fixes
   on the pill. Subtracting the goal here made the client's set smaller than the set the server counts, which is what #1524 is
   about: the day closed on the client and stayed open on the server.

   READ THIS BEFORE CHASING A RED: the test pins the whole set on purpose, so it also fails when another goal's rule changes. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const GOALS = [['collect', 'Collect 5 items', 5], ['stamp', 'Stamp a landmark', 1], ['chat', 'Say hello in chat', 1], ['route', 'Travel 400 m on a vehicle', 400]]; /* #1526 the city goal left the set */

/* the two functions as shipped, run against a world we control */
function offeredIn(city, online, landmarks) {
  const a = app.slice(app.indexOf('function goalOffered('));
  const b = app.slice(app.indexOf('function goalsOffered('), app.indexOf('function goalsOffered(') + 160);
  const src = a.slice(0, a.indexOf('\n}') + 2) + '\n' + b.slice(0, b.indexOf('}') + 1);
  const state = { _online: online, city };
  return new Function('GOALS', 'state', 'LANDMARK_NAMES', src + '\nreturn goalsOffered();')(GOALS, state, landmarks).map(g => g[0]);
}

const LM = { mumbai: 'Gateway of India (Mumbai)', delhi: 'India Gate (New Delhi)' };
const FOUR = ['collect', 'stamp', 'chat', 'route'];

/* the server is where the stamp is judged, and it does not ask for a landmark */
const stampRoute = server.slice(server.indexOf("if (action === 'stamp')"), server.indexOf("if (action === 'stamp')") + 3000);
assert.ok(/CITIES\.some\(c => c\[0\] === city\)/.test(stampRoute), 'the stamp route checks the city is real');
assert.ok(/citySeenSince/.test(stampRoute), 'and that the player is there');
assert.ok(!/LANDMARK_NAMES/.test(stampRoute), 'and never whether the city has a landmark: a stamp in a label-only district is accepted');

/* so the goal stays in the set everywhere, and the client does not subtract it */
for (const city of ['mumbai', 'elysiumhub', 'lagosisland', 'bogotadowntown']) {
  assert.deepEqual(offeredIn(city, 1, LM), FOUR, 'the whole set is offered in ' + city + ', alone');
}
assert.deepEqual(offeredIn('lagosisland', 2, LM), FOUR, 'and with company, unchanged');

console.log('1426 stamp reachability: the set keeps the stamp everywhere; the server is what judges a stamp, and it does not ask for a spire');
