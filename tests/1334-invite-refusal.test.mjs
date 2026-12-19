/* #1334 an expired invite link is the only thing a player gets for tapping a shared link that no longer works, and it arrived
   in a toast with no sound - the same silence #1328 fixed for the ride refusals.

   The property: every refusal in the game sounds the same, so a player learns one sound rather than one per feature. This
   pins that both expired-invite branches use the shared refusal cue and that the working-invite lines do not. Fails on 1333. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const expired = [...app.matchAll(/pushToast\('That invite has expired[^']*', 'invite', true\);/g)];
assert.equal(expired.length, 2, 'two expired-invite lines');

for (const m of expired) {
  const line = app.slice(m.index, m.index + m[0].length + 40);
  assert.ok(/sfxNo\(\)/.test(line), 'refused with the shared refusal cue: ' + m[0].slice(0, 60));
}

/* and the invite lines that mean something worked stay on their own cue */
for (const text of ['You joined your friend here.', 'Look applied here.']) {
  const i = app.indexOf(text);
  if (i < 0) continue;
  const line = app.slice(i - 40, i + 120);
  assert.ok(!/sfxNo\(\)/.test(line), 'not a refusal: ' + text);
}
/* deliberately not a total count: pinning the number of refusal sites broke the next commit that wired two more (#1336), and
   the property here is that these two branches speak, not how many branches exist in the game */
assert.ok((app.match(/sfxNo\(\)/g) || []).length >= 8, 'no refusal site lost its cue');
