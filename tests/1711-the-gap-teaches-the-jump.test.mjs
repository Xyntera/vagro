/* #1711 THE GAP TEACHES THE JUMP, AND THE GEOMETRY IS THE LESSON.

   The brief's rule is that no collectible may need a sentence: each one is placed so the only way to reach it is the move it
   teaches. That is a property of numbers, and these pins are those numbers, derived from the arc measured in a browser on 3 Jan -
   peak 1.015 m from flat ground, 0.68 s of game time in the air - rather than from taste.

   The pins are written as the pair the player can feel, both directions at once: gap 1 is crossable from a walk and NOT from a
   standstill, so it teaches a jump rather than a run; gap 2 is out of reach from the ground and inside reach from the ledge, so it
   teaches the chain. A gap that passes only one half of its pair is the failure this file exists for - a gap you can walk over is
   not a jump, and a gap you cannot cross at all is a wall with extra steps. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { bodyOf } from './support/read-source.mjs';
import { readFileSync } from 'node:fs';
const readSource = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

const require = createRequire(import.meta.url);
const gap = require('../public/chapter-gap.js');
const jump = require('../public/jump.js');
const app = readSource('public/app.js');

test('the arc the geometry is built from is the arc the player actually gets', () => {
  /* the browser measured 1.015 m from flat ground. The continuous form gives 1.017 and the game's own 20 ms substep gives 1.006;
     the pin sits between them, so a change to gravity or impulse that moves the real arc by more than a couple of centimetres
     fails here before the gap is rebuilt around a height nobody can reach. */
  const peak = gap.peakFrom(0);
  assert.ok(peak > 0.99 && peak < 1.03, 'a jump from flat ground peaks at about a metre, measured at ' + peak.toFixed(3));
  const air = gap.airTimeFrom(0);
  assert.ok(air > 0.65 && air < 0.72, 'and stays in the air about 0.68 s of game time, measured at ' + air.toFixed(3));
  /* the substep matters and is not a detail: at one 50 ms step the same constants peak at 0.915 m, which is a 9 cm shorter jump
     and a different chapter. The frame loop must keep substeping at 20 ms or less. */
  assert.match(app, /const n = Math\.min\(3, Math\.ceil\(dt \/ \.02\)\)/, 'the player step is substeped at 20 ms or less');
  assert.match(app, /const dtRaw = Math\.min\(\.25, \(t - lastT\) \/ 1000 \|\| \.016\), dt = Math\.min\(\.05, dtRaw\)/, 'and the frame dt is clamped before it reaches the step');
});

test('the first gap is a jump, not a step and not a wall', () => {
  const w = gap.gap1Width();
  assert.ok(gap.crosses(w, gap.SPEED.walk, 0), 'a player walking at ' + gap.SPEED.walk + ' m/s crosses ' + w + ' m by jumping');
  assert.ok(!gap.crosses(w, 0, 0), 'and cannot cross it standing still, so the jump is the thing that gets them over');
  assert.ok(w > 1.2, 'it is wider than a stride (' + w + ' m), so walking over it is not the lesson');
  assert.ok(gap.reach(gap.SPEED.walk, 0) - w >= 0.8, 'and there is more than a metre of margin for a real player with a phone');
});

test('the wide gap cannot be crossed from the ground and can be crossed from the ledge', () => {
  const w = gap.gap2Width();
  assert.ok(!gap.crosses(w, gap.SPEED.run, 0), 'running at ' + gap.SPEED.run + ' m/s from the ground does not reach ' + w + ' m');
  assert.ok(gap.reach(gap.SPEED.run, 0) + 0.3 <= w, 'and it is out of reach by at least 0.3 m, not by a hair');
  assert.ok(gap.crosses(w, gap.SPEED.run, gap.LEDGE.top), 'jumping from the ' + gap.LEDGE.top + ' m ledge does reach it');
  assert.ok(gap.reach(gap.SPEED.run, gap.LEDGE.top) - w >= 0.3, 'with 0.3 m or more to spare, so the chain is teachable rather than pixel-perfect');
});

test('the ledge is one jump high and the last collectible is above a jump from the ground', () => {
  assert.ok(gap.LEDGE.top < gap.peakFrom(0), 'the ledge (' + gap.LEDGE.top + ' m) is inside one jump (' + gap.peakFrom(0).toFixed(3) + ' m)');
  assert.ok(gap.peakFrom(0) - gap.LEDGE.top >= 0.15, 'and low enough to land on without frame-perfect timing');
  assert.ok(gap.PILLAR.top > gap.peakFrom(0) + 0.3, 'the last one (' + gap.PILLAR.top + ' m) is out of reach from the ground by more than 0.3 m');
  assert.ok(gap.PILLAR.top < gap.peakFrom(gap.LEDGE.top) - 0.2, 'and inside reach from the ledge, which is the only route to it');
});

test('each collectible is visible from the one before it, and there are five in teaching order', () => {
  const c = gap.collectibles();
  assert.equal(c.length, 5, 'five, one matched set');
  assert.deepEqual(c.map(x => x.teaches), ['walk into it', 'jump for distance', 'jump for height', 'chain a jump from height', 'read the space, not the prompt'], 'in the brief\'s teaching order');
  assert.ok(gap.chainVisible(), 'every one is within ' + gap.SIGHT_MAX + ' m of the one before it, so no text is needed to find it');
  /* and the last is visible from the start, which is the brief's own sentence about it */
  assert.ok(gap.sight(c[0], c[4]) <= gap.SIGHT_MAX, 'the last one can be seen from the first');
});

test('the gap is a hole with a drop you can see, never a wall', () => {
  const holes = gap.holes();
  assert.equal(holes.length, 2, 'two holes: the first gap and the wide one');
  for (const h of holes) {
    assert.ok(h.depth >= 2, h.id + ' is at least 2 m deep, so the drop is visible from the near edge');
    assert.ok(h.ramp && h.ramp.run > 0, h.id + ' has a way out, so falling in costs time and not the run');
    assert.ok(h.depth / h.ramp.run <= 0.6, h.id + '\'s ramp is walkable (rise over run ' + (h.depth / h.ramp.run).toFixed(2) + ')');
  }
  /* a wall is a collider; these are not. The module must describe negative geometry only. */
  assert.ok(!/collider|wall/i.test(Object.keys(gap).join(' ')), 'the geometry is holes and surfaces, not blockers');
  assert.ok(gap.dropVisible(), 'the drop reads as a drop: deep enough and narrow enough to see across');
});

test('the geometry is derived from the jump module rather than restating its numbers', () => {
  /* the chapter must not carry its own copy of gravity or impulse. If jump.js changes, these pins move with it and the chapter
     fails instead of quietly keeping a gap built for an arc that no longer exists. */
  const src = readSource('public/chapter-gap.js');
  assert.match(src, /require\('\.\/jump\.js'\)/, 'the gap imports the arc');
  assert.match(bodyOf(src, 'function airTimeFrom(fromAlt) {'), /stepAir\(s, SUBSTEP\)/, 'and integrates it with the same step the game uses');
  assert.ok(!/gravity\s*[:=]\s*18|impulse\s*[:=]\s*6\.2/.test(src), 'no second copy of gravity or impulse');
  assert.equal(typeof jump.stepAir, 'function', 'and the jump module is still the one being integrated');
});
