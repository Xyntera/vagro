/* #1710 THE JUMP IS A PICTURE UNTIL SOMETHING LIFTS THE PLAYER.

   A jump request sends an emote and the rig hops; the client has no gravity, no vertical velocity and no grounded state on foot, so
   nothing leaves the ground. The chapter's five collectibles are built to teach a mechanic that has to exist first.

   This measures the arc rather than reading it: the peak, the air time, the landing, and the two properties the rest of the game
   depends on - a player on the ground stays on the ground (so the open world is unchanged, which is R1), and a player never ends a
   step below the ground. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const require = createRequire(import.meta.url);
const { JUMP, stepAir, jumpFrom, peakHeight, airTime } = require('../public/jump.js');

const run = (alt, vy, seconds, dt = 1 / 60) => {
  let s = { alt, vy }, peak = alt, frames = 0, landed = false;
  for (let t = 0; t < seconds; t += dt) {
    s = stepAir(s, dt); frames++;
    peak = Math.max(peak, s.alt);
    if (s.grounded && frames > 1) { landed = true; break; }
  }
  return { ...s, peak, frames, landed };
};

test('standing still is standing still: the open world is untouched', () => {
  const s = stepAir({ alt: 0, vy: 0 }, 1 / 60);
  assert.deepEqual(s, { alt: 0, vy: 0, grounded: true }, 'no gravity on a grounded player, so nothing about walking changes');
  const still = run(0, 0, 2);
  assert.equal(still.alt, 0, 'and two seconds of it stays on the ground');
  assert.equal(still.peak, 0, 'without drifting up');
});

test('a jump leaves the ground, peaks, and comes back', () => {
  const j = run(0, jumpFrom(true), 3);
  assert.ok(j.peak > 0.95 && j.peak < 1.1, `the peak is about a metre: ${j.peak.toFixed(2)} m`);
  /* the closed form is the design figure; the simulation peaks about 5 cm lower because gravity is applied before the position
     moves. Build geometry against the simulated number: a ledge one jump high is 0.95 m, not 1.07. */
  assert.ok(peakHeight() - j.peak > 0 && peakHeight() - j.peak < 0.08,
    `the simulated peak sits just under the closed form: sim ${j.peak.toFixed(3)} m vs ${peakHeight().toFixed(3)} m`);
  assert.equal(j.alt, 0, 'it lands');
  assert.equal(j.vy, 0, 'and stops falling');
  assert.equal(j.grounded, true, 'grounded again');
  assert.ok(j.frames / 60 > airTime() * 0.9 && j.frames / 60 < airTime() * 1.1, `the air time is the one computed: ${(j.frames / 60).toFixed(2)} s`);
});

test('a jump in the air is not a double jump, and nothing is jumped from a swim or a seat', () => {
  assert.equal(jumpFrom(false), 0, 'no impulse without the ground');
  assert.equal(jumpFrom(true), JUMP.impulse, 'and the full impulse from it');
});

test('the player never ends a step below the ground', () => {
  /* the failure this exists for: a fall that overshoots in one frame and leaves the body under the world, where it can see through
     the floor and nothing can push it back up */
  const deep = stepAir({ alt: 0.01, vy: -JUMP.maxFall }, 0.5);
  assert.equal(deep.alt, 0, 'a fast fall from just above the ground lands at zero, not below it');
  assert.equal(deep.grounded, true);
  let s = { alt: 3, vy: 0 };
  for (let i = 0; i < 600; i++) { s = stepAir(s, 1 / 60); assert.ok(s.alt >= 0, 'every frame of a long fall is at or above the ground'); }
  assert.equal(s.alt, 0);
});

test('a step that is not a step does not move the player', () => {
  assert.equal(stepAir({ alt: 2, vy: 3 }, 0).alt, 2, 'dt of zero keeps the height');
  assert.equal(stepAir({ alt: 2, vy: 3 }, 5).alt, 2, 'and so does an absurd one, rather than teleporting on a tab that was asleep');
});

test('the step integrates it only on foot, and the jump request is what lifts the player', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const step = bodyOf(app, 'function updatePlayer(dt) {');
  assert.ok(step.includes('stepAir({ alt: player.alt || 0, vy: player.vy }, dt)'), 'the player step integrates the arc');
  /* the guard is the whole reason the open world is safe: flight, a vehicle, a swim and a city crossing all keep their own vertical
     behaviour, and only a player on their own feet is integrated here */
  const guard = step.slice(step.indexOf('if (!FLYK.has(player.vkind) && !player.vkind'), step.indexOf('stepAir({ alt: player.alt'));
  for (const cond of ['!FLYK.has(player.vkind)', '!player.vkind', '!state._swim', '!state.transit', '!state.journey']) {
    assert.ok(guard.includes(cond), 'the integration is skipped for ' + cond);
  }
  const req = app.slice(app.indexOf('const requestJump = () => {'), app.indexOf('state._jump = requestJump'));
  assert.match(req, /const vy = jumpFrom\(player\.grounded !== false\)/, 'the gesture asks for the impulse');
  assert.match(req, /if \(vy\) \{ player\.vy = vy;/, 'and only applies it when there is one, so a tap in mid-air cannot stack height');
  assert.match(req, /state\._jumpAt = performance\.now\(\); flushJump\(state\._jumpAt\)/, 'the animation that already shipped still plays');
});
