/* #1424g The win screen showed a total the client had guessed.

   setPoints(state.points + g.reward.points) was one of only two places in the client that adds to a client value, and the
   other one (3563) has a correction in the same function. This one had none. Wrong low on the ordinary returning path: 6995
   seeds the pill from the account saved in localStorage and resyncPointsRetry then tries to correct it, and a retry exists
   because a cold free host can fail - so a returning player opens on a saved number, and a win adds 10 to that stale base.
   Wrong high when the server total already contains the win by the time the finished game renders: a collect that resolved in
   between, or a second device finishing the game, puts the +10 on top of a total that already has it.

   Measured on the deployed build before this change: a win rendered the pill as 10 while GET /players/<id> said 25.

   THE FIX: read the server's total back (resyncPoints) instead of adding. The chime stays, because the moment is still worth
   a sound; only the arithmetic goes.

   WHAT THIS TEST CANNOT SEE: it reads the source. It cannot prove the pill then matches the server, which is a measurement -
   win a game on a session that opened on a saved total and compare the pill with GET /players/<id>. It also cannot see the
   resync failing (a boundedRead that does not land), in which case the pill keeps its previous number rather than a wrong
   one, which is the safe direction but not the right one. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
/* bounded by the next top-level comment after the reward block, not by a line inside the render above it */
const start = app.indexOf("if (g.status === 'finished' && g.you >= 0 && ludoRewarded !== g.id)");
const block = app.slice(start, app.indexOf('/* #256 the bundle', start));

test('the finished-game reward reads the server total instead of adding to the client one', () => {
  assert.ok(block.length > 0 && block.includes('ludoRewarded = g.id'), 'the reward block is found');
  assert.ok(!/state\.points\s*\+\s*g\.reward\.points/.test(app), 'no client-side addition of a reward survives anywhere');
  assert.match(block, /resyncPoints\(\)/, 'the render asks the server for the total it paid');
});

test('the moment still sounds', () => {
  assert.match(block, /chime\(\[523, 659, 784\], \.4\)/, 'the win chime is kept');
});
