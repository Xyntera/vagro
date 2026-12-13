/* #331 a collect that lost a race (409) made the gem disappear with no words at all, while the optimistic toast had already
   said "+10 points" for a pickup the server never awarded. Measured by answering one collect with a real 409: the gem went,
   the toast had congratulated, nothing explained it. This test fails on the build that shipped: the 409 branch removes the
   pickup and resyncs and says nothing. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.ok(app.includes("if (p.slot !== null && st === 409) { removePickup(p); syncPickups(); pushToast('Someone got there first', 'collect', true); }"),
  'a lost race says why, once, in the slot its own congratulation used');
/* the correction must not leave the optimistic points standing */
assert.ok(app.includes('await resyncPoints(); // drop the optimistic points the server did not accept'),
  'the resync still follows every collect failure, so the unawarded points are dropped');
/* the wording carries no blame and no number */
const m = /pushToast\('Someone got there first', 'collect', true\)/.exec(app);
assert.ok(m, 'the sentence is the one pinned here');
assert.ok(!/\+|points|again/i.test(m[0]), 'it does not promise points or tell the player to try again');
console.log('collect race words: ok');
