/* #1427 The Echo Dance countdown kept ticking after this player had submitted.

   The status line ended with " · Ns" built from g.inputMs - the time left in the input phase - and it was appended whatever
   the player's own state was. Once they had submitted, the line read "(submitted - waiting for Computer) · 4s" and counted
   down through the four seconds the computer takes to answer. That is a clock telling a player to hurry when there is nothing
   left for them to do, and it is the same class as any instruction that keeps asking for an action already taken.

   THE CHANGE: the seconds are inside the branch for a player who has not submitted. The submitted branch carries only the
   wait.

   WHAT THIS TEST CANNOT SEE: it reads the source, so it can show the clock is in the right branch and nothing about what a
   player sees. The reading that settles it is a rig on a real computer game: submit, then sample #echo-status twice a second
   apart while the computer answers, and check no number appears after "waiting for". */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the input clock is only shown to a player who can still tap', () => {
  const at = app.indexOf("else st = 'Round ' + g.round + ' - tap the '");
  assert.ok(at > 0, 'the input-phase status line is still where this test reads it');
  const line = app.slice(at, app.indexOf('\n', at));
  const q = line.indexOf('(g.submitted[g.you] ?');
  const colon = line.indexOf(": ' · ' + Math.ceil(g.inputMs", q);
  assert.ok(q > 0, 'the line branches on this player having submitted');
  assert.ok(colon > q, 'and the clock is that ternary\'s else-branch, so a submitted player never reaches it');
  assert.equal(line.split('Math.ceil(g.inputMs').length - 1, 1, 'the clock appears once, inside that branch');
  assert.match(line.slice(colon), /^: ' · ' \+ Math\.ceil\(g\.inputMs \/ 1000\) \+ 's'\);/, 'and it closes the line as the else-branch');
});

test('the submitted line still says what the player is waiting for', () => {
  const at = app.indexOf("else st = 'Round ' + g.round + ' - tap the '");
  const line = app.slice(at, app.indexOf('\n', at));
  assert.match(line, /' \(submitted - waiting for ' \+ \(names\[1 - g\.you\] \|\| 'the other dancer'\) \+ '\)'/, 'and names the other dancer rather than an empty wait');
});
