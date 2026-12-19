/* #1368 "No move possible. Roll again." was taken out of this list: the roll happened and the line reports its outcome, so it is
   a plain toast, not a refusal - the #1350 shape again. */

/* #1365 the same class on the social surfaces: no invite link in this spot, no move possible, the dance has ended, this browser
   cannot do voice, and that player is not in this city. Every one is the answer to a tap that did not happen, and every one was
   silent while the travel and ride answers already speak.

   The property is the toast kind from #1352. Fails on 1364. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const lines = [
  'No invite link in this spot',
  'That dance ended. Choose a move or wait for the next one.',
  'This browser does not support voice chat.',
  'They are not in this city right now.',
];
for (const text of lines) {
  const found = [...app.matchAll(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))];
  assert.ok(found.length > 0, 'line still exists: ' + text);
  for (const m of found) {
    const before = app.slice(Math.max(0, m.index - 20), m.index);
    assert.ok(/refuse\(/.test(before), 'refuses through the one helper: ' + text);
  }
}
