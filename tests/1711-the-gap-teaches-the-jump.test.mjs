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

test('the area the geometry needs is a strip with two holes cut out of it, and nothing to walk around', () => {
  const a = gap.buildChapterArea();
  /* the ground quads plus the holes must be exactly the strip: no overlap, no missing metre, so a builder that draws the quads
     draws a hole rather than a hole-shaped texture */
  const spans = [...a.ground.map(q => [q.x0, q.x1]), ...a.holes.map(h => [h.x0, h.x1])].sort((p, q) => p[0] - q[0]);
  assert.equal(spans[0][0], 0, 'the strip starts at the spawn end');
  assert.equal(spans[spans.length - 1][1], gap.AREA.length, 'and ends at the far end');
  for (let i = 1; i < spans.length; i++) assert.equal(spans[i][0], spans[i - 1][1], 'the spans meet with no gap and no overlap at ' + spans[i][0]);
  for (const h of a.holes) {
    for (const q of a.ground) assert.ok(q.x1 <= h.x0 || q.x0 >= h.x1, 'no ground quad is drawn over the hole at ' + h.id);
  }
  assert.equal(a.width, gap.AREA.width, 'the holes span the whole width, which is what makes going around impossible');
});

test('the way out of a hole is inside the hole and walkable', () => {
  const a = gap.buildChapterArea();
  assert.equal(a.ramps.length, a.holes.length, 'one ramp per hole');
  for (const r of a.ramps) {
    const h = a.holes.find(x => x.id === r.hole);
    assert.ok(r.x0 >= h.x0 && r.x1 <= h.x1, r.hole + ': the ramp stays inside the hole, so it cannot widen the strip or block the far edge');
    assert.ok(r.zFrom >= -gap.AREA.width / 2 && r.zTo <= gap.AREA.width / 2, r.hole + ': and inside the strip in z');
    assert.equal(r.yFrom, -h.depth, r.hole + ': it starts on the hole floor');
    assert.equal(r.yTo, gap.AREA.ground, r.hole + ': and ends at ground level');
    assert.ok(r.riseOverRun <= 0.6, r.hole + ': the slope is walkable at ' + r.riseOverRun + ' rise over run');
  }
});

test('every collectible is placed on the surface that teaches it, and nothing is a wall', () => {
  const a = gap.buildChapterArea();
  assert.equal(a.walls.length, 0, 'the chapter has no blockers: a hole teaches, a wall blocks');
  const p = a.pickups;
  assert.equal(p.length, 5, 'five placements');
  assert.equal(p[0].on, 'ground', 'the first is on the walking line');
  assert.ok(p[0].x < gap.GAP1.x0, 'before the first gap, so it teaches walking before it teaches jumping');
  assert.equal(p[1].on, 'ground', 'the second is on the far side of the first gap');
  assert.ok(p[1].x > gap.GAP1.x1, 'past the gap, so reaching it means crossing');
  assert.equal(p[2].on, 'ledge');
  assert.equal(p[2].top, gap.LEDGE.top, 'the third stands on the ledge, at the ledge height');
  assert.ok(p[3].x > gap.GAP2.x1, 'the fourth is past the wide gap');
  assert.equal(p[4].on, 'pillar');
  assert.ok(p[4].x > gap.GAP2.x0 && p[4].x < gap.GAP2.x1, 'the last one is over the wide gap, on the pillar');
  assert.equal(p[4].top, gap.PILLAR.top);
  /* and it is above a jump from the ground: the property that makes it the last one rather than the easiest */
  assert.ok(p[4].top > gap.peakFrom(0), 'standing on the ground cannot reach it');
});

test('the floor under a point is the surface the player would stand on, everywhere in the area', () => {
  assert.equal(gap.floorAt(6, 0), 0, 'the walking line is ground level');
  assert.equal(gap.floorAt(11, 0), -gap.HOLE_DEPTH, 'the middle of the first hole is the hole floor, a drop you can see');
  assert.equal(gap.floorAt(17, 0), gap.LEDGE.top, 'the ledge is its own height');
  assert.equal(gap.floorAt(21, 0), gap.PILLAR.top, 'the pillar stands inside the wide hole and is its own height, not the hole floor');
  assert.equal(gap.floorAt(21, 4), -gap.HOLE_DEPTH, 'and the hole beside the pillar is still the hole');
  assert.equal(gap.floorAt(31, 0), null, 'outside the strip there is no chapter floor, and null is not ground level');
  /* the ramp is the way out, and it has to be continuous: a step in it would be a wall for a player walking up */
  let prev = null;
  for (let z = -7; z <= -2; z += 0.1) {
    const f = gap.floorAt(11, +z.toFixed(2));
    assert.ok(f >= -gap.HOLE_DEPTH - 0.001 && f <= 0.001, 'the ramp stays between the hole floor and the ground at z=' + z.toFixed(1));
    if (prev !== null) assert.ok(f - prev <= 0.1, 'and rises without a step at z=' + z.toFixed(1));
    prev = f;
  }
  assert.equal(gap.floorAt(11, -2), 0, 'the ramp reaches ground level at its top end');
});

test('a player in a hole cannot jump out of it, which is why the ramp exists', () => {
  /* alt is height above the surface under the player, so a jump out of a hole has to beat the hole's depth: the same 1.006 m that
     clears the ledge is nowhere near the 2.5 m to the top of a hole. */
  const rise = gap.peakFrom(0);
  assert.ok(rise < gap.HOLE_DEPTH, 'a jump gains ' + rise.toFixed(2) + ' m, short of the ' + gap.HOLE_DEPTH + ' m from a hole floor to the ground, so the ramp is the only way out');
});
