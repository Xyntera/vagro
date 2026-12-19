/* #1368 "No move possible. Roll again." fires after the player's roll succeeded and the dice produced no legal move. They asked
   to roll and they rolled; the line reports the outcome of the turn. #1365 wired it to the refusal note, which told a player who
   had just taken their turn that their tap was refused - the same shape as #1350.

   The property: the cue follows the act. Fails on 1367. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const i = app.indexOf('No move possible. Roll again.');
assert.ok(i > 0, 'the line still exists');
const before = app.slice(Math.max(0, i - 30), i);
assert.ok(/pushToast\(/.test(before), 'it is a plain toast');
assert.ok(!/refuse\(/.test(before), 'and not a refusal');
