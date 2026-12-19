/* #1337 "You met every little traveler in the world!" is the largest collection in the build and it arrived in a toast three
   seconds late with no sound.

   The property: it is the same kind of event as finishing a trail (a collection completed), so it plays the same figure
   rather than a new one a player has to learn. Fails on 1336: the toast is silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const i = app.indexOf("'travall'");
assert.ok(i > 0, 'the travall toast is still there');
const call = app.slice(i - 220, i + 200);
assert.ok(/sfxTrail\(\)/.test(call), 'the collection-complete line plays the collection-complete cue');

/* same kind, not a new sound: no second cue function was added for it */
assert.equal((app.match(/function sfxTravAll\(/g) || []).length, 0, 'no separate cue');
assert.equal((app.match(/function sfxTrail\(/g) || []).length, 1, 'one trail cue, reused');

/* and the cue still runs inside the delayed callback, not at the moment the last traveler is found, so it lands with the line */
assert.ok(/setTimeout\(\(\) => \{ pushToast\('You met every little traveler in the world!', 'travall', true\); try \{ sfxTrail\(\); \}/.test(app),
  'the cue rides the same callback as the line');
