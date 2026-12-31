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

/* THE DISTRICT TOTALS CARRY THE SAME SHAPE, AND THE SAME WAY TO BE WIRED BACKWARDS. `bumpDistrict` writes three columns from
   four placeholders - (id, points, players) VALUES ($1, LEAST($4, $3), $2) - so the players delta and the points delta sit
   next to each other in the array and the cap sits one further along. Swapping the last two of [id, playersDelta, pointsDelta,
   POINT_CAP] left the suite green at 3 pass / 0 fail. A district total is not a player's balance, but it is a leaderboard that
   decides what a player sees, and the same swap in a payout pays the wrong person's number. */
const districts = [...src.matchAll(/INSERT INTO districts \(id, points, players\) VALUES \(\$1, LEAST\((\$\d+)(?:::int)?, (\$\d+)\), (\$\d+|0)\)[^\[]*\[([^\]]*)\]/g)]
  .map(m => ({
    cap: m[1], points: m[2], players: m[3],
    args: m[4].split(',').map(x => x.trim()),
    conflict: /ON CONFLICT \(id\) DO UPDATE SET points = LEAST\((\$\d+), districts\.points::bigint \+ (\$\d+)\)/.exec(m[0])
  }));

test('every district upsert was found, and the cap is the argument in the placeholder that bounds the total', () => {
  assert.equal(districts.length, 2, 'bumpDistrict and payLudo, each with its array on the statement');
  for (const d of districts) {
    assert.equal(d.args[Number(d.cap.slice(1)) - 1], 'POINT_CAP', 'the cap placeholder takes the cap: ' + JSON.stringify(d));
    assert.notEqual(d.args[Number(d.points.slice(1)) - 1], 'POINT_CAP', 'the placeholder added to districts.points takes the award: ' + JSON.stringify(d.args));
    assert.ok(d.conflict, 'the upsert still bounds the conflict branch the same way: ' + JSON.stringify(d));
    assert.equal(d.conflict[1], d.cap, 'the INSERT and the ON CONFLICT bound with the same placeholder: ' + JSON.stringify(d));
    assert.equal(d.conflict[2], d.points, 'and add the same placeholder: ' + JSON.stringify(d));
  }
});

test('the players count is the players argument, not the points argument', () => {
  const bump = districts.find(d => d.args.includes('playersDelta'));
  assert.ok(bump, 'bumpDistrict carries a players delta');
  assert.equal(bump.args[Number(bump.players.slice(1)) - 1], 'playersDelta', 'the players column takes the players delta: ' + JSON.stringify(bump.args));
  assert.equal(bump.args[Number(bump.points.slice(1)) - 1], 'pointsDelta', 'the points column takes the points delta: ' + JSON.stringify(bump.args));
});
