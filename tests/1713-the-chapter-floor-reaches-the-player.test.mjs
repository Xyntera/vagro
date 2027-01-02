/* #1711 THE FLOOR HAS TO REACH THE PLAYER, OR THE CHAPTER IS A FLAT ROOM WITH PAINTED HOLES.

   The change is inert in every city - it is guarded on the world declaring itself the chapter, and no city does - so these pins
   are about the two things that must be true when the spawn lands: a drop becomes a fall, and a rise is not a free climb. They
   are written against the shipped source because the player step is browser code and a rig cannot yet stand in a chapter.

   The contract the pins rest on is in chapter-gap.js: `alt` is height above the surface under the player, not absolute height. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const step = bodyOf(app, 'function updatePlayer(dt) {');
const block = bodyOf(step, 'if (worldData && worldData.chapter && worldData.floorAt)');

test('the floor reaches the player only in the chapter, so every city is untouched', () => {
  /* bodyOf returns the BODY, so the guard is asserted on the step and the contents on the body */
  assert.match(step, /if \(worldData && worldData\.chapter && worldData\.floorAt\)/, 'guarded on the world saying it is the chapter');
  assert.ok(block.length > 100, 'and the guarded body is the one being read below');
  assert.ok(step.indexOf('worldData.chapter') < step.indexOf('stepAir({ alt: player.alt || 0, vy: player.vy }, dt)'), 'the floor is resolved before the arc is stepped, so the arc uses this frame\'s surface');
  /* the city path: no world but a chapter sets `chapter`, so the block cannot run there. A pin rather than a promise. */
  const worlds = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8');
  assert.ok(!/chapter/.test(worlds), 'the open world does not claim to be a chapter');
});

test('a drop is a fall and a landing is on the floor the player landed on', () => {
  assert.match(block, /f < was - 0\.02/, 'a surface below the last one is noticed');
  assert.match(block, /player\.alt = \(player\.alt \|\| 0\) \+ \(was - f\)/, 'and the drop becomes height above the new surface');
  assert.match(block, /player\.grounded = false/, 'so the player is in the air, not standing on a floor that is no longer there');
  assert.match(step, /player\.alt = air\.alt; player\.vy = air\.vy; player\.grounded = air\.grounded;/, 'and the existing arc lands them, with alt zero at the floor under them');
});

test('a rise is not a free climb', () => {
  /* the threshold is read out of the source rather than matched as text: what matters is the height a player can walk up without
     jumping, and a pin on the literal 0.25 would pass a change to 0.3 that quietly turns the ledge into a stair. */
  const m = block.match(/f - was <= ([0-9.]+)/);
  assert.ok(m, 'the step-up has a threshold');
  const stepUp = Number(m[1]);
  assert.ok(stepUp > 0 && stepUp <= 0.3, 'a step up is at most 0.3 m, read as ' + stepUp);
  assert.ok(stepUp < 0.8, 'and well under the ledge, which is a jump');
  assert.ok(!/player\.alt = \(player\.alt \|\| 0\) \+ \(f - was\)/.test(block), 'a rise never becomes height: that would be a lift, and the ledge is supposed to be a jump');
  /* and the block does not zero the vertical velocity when it is merely walking, or a jump would be cancelled by the floor */
  const climb = block.slice(block.indexOf('f > was + 0.02'));
  assert.match(climb, /player\.vy = 0/, 'the step-up branch settles the player, and it is the only branch that does');
  assert.equal((block.match(/player\.vy = 0/g) || []).length, 1, 'exactly one place touches vy, in the step-up branch');
});
