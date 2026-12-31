/* #1580 THE ARGUMENTS, NOT THE TEXT.

   `UPDATE players SET points = LEAST($3, points::bigint + $2)` pays `points + $2`, capped at `$3`. The array beside it is
   `[playerId, points, POINT_CAP]`. Fourteen tests in this suite pin the SQL text and not one pinned the array, so swapping the
   last two arguments - paying `POINT_CAP + points` capped at `points`, which pays nothing for a player under the cap and caps a
   large award at the award itself - left every one of them green. Verified by mutation: the swap was made in server.js, the
   stamp-payout test stayed 3 pass / 0 fail, and it is restored.

   So this reads the two facts that make the order correct and nothing else: the placeholder the delta sits in, and the
   placeholder the cap sits in. It is deliberately narrow - a payout is money and the array is the only place the two can be
   confused. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* every payout statement, its placeholder text and its argument array, read together because the bug is the gap between them */
const payouts = [...src.matchAll(/UPDATE players SET points = LEAST\((\$\d+), points::bigint \+ (\$\d+)\)[^\[]*\[([^\]]*)\]/g)]
  .map(m => ({ cap: m[1], delta: m[2], args: m[3].split(',').map(x => x.trim()) }));

test('every statement that caps a payout was found, and each names a cap and a delta', () => {
  /* five today: the stamp payout, the traveler payout, the drop award, the admin award and the free-points path. The count is
     exact so adding a sixth is a prompt to read it, not a silent pass. */
  assert.equal(payouts.length, 5, 'every LEAST(cap, points + delta) statement in server.js');
  for (const p of payouts) {
    assert.notEqual(p.cap, p.delta, 'the cap and the delta are different placeholders: ' + JSON.stringify(p));
    const highest = Math.max(...[p.cap, p.delta].map(x => Number(x.slice(1))));
    assert.equal(p.args.length, highest, 'one argument per placeholder up to ' + highest + ': ' + JSON.stringify(p));
  }
});

test('the cap is the cap and the delta is the award, in every one of them', () => {
  for (const p of payouts) {
    const i = Number(p.delta.slice(1)) - 1, j = Number(p.cap.slice(1)) - 1;
    assert.equal(p.args[j], 'POINT_CAP', 'the placeholder that bounds the total (' + p.cap + ') takes the cap: ' + JSON.stringify(p.args));
    assert.notEqual(p.args[i], 'POINT_CAP', 'the placeholder that is added (' + p.delta + ') takes the award, not the cap: ' + JSON.stringify(p.args));
  }
});

test('the city row is written with the city the payout returned, and the same delta', () => {
  const rows = [...src.matchAll(/INSERT INTO city_points \(player_id, city, points\) VALUES \(\$1,\$2,\$3\) ON CONFLICT \(player_id, city\) DO UPDATE SET points = city_points\.points \+ \$3'[^\n]*/g)];
  assert.equal(rows.length, 3, 'one per path that pays: stamp, traveler, and the award that pays a drop');
  for (const r of rows) {
    assert.match(r[0], /up\.rows\[0\]\.city|row\.city/, 'the city is the one the payout row returned, not a value the request named');
    assert.match(r[0], /Number\((points|delta)\)/, 'the amount is the same delta the payout used');
  }
});
