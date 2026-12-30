/* #1562 `collected` HAD TWO WRITERS AND THEY MEASURED DIFFERENT THINGS.

   One wrote the client's own pickup count (#369, `body.collected`). The other, on the pickup funnel step, wrote
   `player.points - JOIN_BONUS` - points above the join bonus, which is not a count of anything. The store keeps the larger with
   GREATEST, so the column recorded whichever number happened to be bigger: a session with 1,235 points and a handful of pickups
   read 1,235, and a session whose step landed before the points were credited read 0 while `first_collect_ms` was present.

   Measured on the nine unmarked sessions before this: six read `collected = 0` while eight carried `first_collect_ms`, and the
   non-zero values were 75, 270 and 1235 - points, not items. So the column could not answer "did this session collect anything",
   which is the question it looks like it answers.

   The assertions below go red if the points write comes back, and red if the count write goes away. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('nothing writes points into the collected column', () => {
  assert.ok(!/mark\('collected',\s*Number\(player\.points\)/.test(server),
    'the points-above-bonus write is gone: ' + (server.match(/mark\('collected',[^)]*\)/g) || []).join(' | '));
});

test('the client count is still the one writer', () => {
  assert.match(server, /mark\('collected', Number\(body\.collected\) \|\| 0, Number\(body\.colseq\) \|\| 0\)/,
    'the client\'s own pickup count is what the column holds');
  const writes = server.match(/mark\('collected'/g) || [];
  assert.equal(writes.length, 1, 'and it is the only write: found ' + writes.length);
});
