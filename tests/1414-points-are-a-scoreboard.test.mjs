/* #1414 where the season checkpoint signs points on chain, the code now says what the number is: a scoreboard the server cannot
   prove. That sentence is the thing that has to survive a rewrite of the route, so it is pinned here rather than left to be
   tidied away as a long comment.

   Fails on the tree before it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('the checkpoint route still signs the points', () => {
  const route = bodyOf(server, "action === 'season' && parts[4] === 'checkpoint'");
  canary(route.length, 200, 'checkpoint route body');
  assert.match(route, /seasonSigner\.signCheckpoint\(player\.wallet, 1, pts, mask, deadline\)/, 'the checkpoint no longer signs the points');
  /* #1700 THE MUTATION THIS PIN MISSED: `player.points = 0;` inserted before the total is computed leaves the signature call exactly as
     quoted and signs a zero, so the on-chain record would disagree with the scoreboard it is supposed to attest. The property is that
     the number signed is the player's own, read and not written by this route. */
  assert.ok(!/player\.points\s*=[^=]/.test(route), 'the route reads the point total, it does not set it');
});

test('the sentence about what those points are sits at the signing site', () => {
  const at = server.indexOf("action === 'season' && parts[4] === 'checkpoint'");
  assert.ok(at > 0, 'the checkpoint route is gone');
  const before = server.slice(Math.max(0, at - 1600), at);
  assert.match(before, /Points are a scoreboard, not a currency\./, 'the line that says what the number is has been removed');
  assert.match(before, /#1412/, 'the sentence no longer names what bounds a collect');
  assert.match(before, /#1413/, 'the sentence no longer names what bounds a stamp');
  assert.match(before, /server-side movement record/, 'the sentence no longer names what has to be built before real value');
});
