// #73 Football bot, pure logic (no DOM, no network). One bot per 1v1: chase the ball, shoot at the player's goal
// when in range, stand on the goal line when the ball is far. The match wiring is done separately by the owner.
// botStep(state, dt, rng) -> { vx, vz, kick, mode, cooldown }
//   state.ball      { x, z, vx, vz }            ball position and ground velocity (m, m/s)
//   state.bot       { x, z, cooldown }          bot position; cooldown = seconds until it may kick again (pass back what we return)
//   state.ownGoal   { x, z }                    centre of the goal the bot defends
//   state.targetGoal{ x, z }                    centre of the goal the bot shoots at (the player's goal)
//   state.pitch     { minX, maxX, minZ, maxZ }  playing area; the bot never leaves it
//   state.speed     walking speed limit, default 4.5 m/s
//   state.goalHalfWidth  half the goal mouth, default 3 (the keeper line is clamped to it)
//   state.kickRange, shootRange, farRange   optional tuning (m): reach 1.6, shoot from 14, defend when the ball is 18 or more away
// rng() returns [0, 1); it only adds a small aim wobble (about 3 degrees), so rng = () => .5 is exact.
// kick is null or { power, dir, vx, vz, vy, spin } straight from kickVelocity (football-physics.js).
import { kickVelocity } from './football-physics.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const BOT_SPEED = 4.5, BOT_KICK_RANGE = 1.6, BOT_SHOOT_RANGE = 14, BOT_FAR_RANGE = 18, BOT_KICK_COOLDOWN = .7;

export function botStep(state, dt, rng = Math.random) {
  const { ball, bot, ownGoal, targetGoal, pitch } = state;
  const speed = Math.min(state.speed || BOT_SPEED, BOT_SPEED), kickRange = state.kickRange || BOT_KICK_RANGE, shootRange = state.shootRange || BOT_SHOOT_RANGE, farRange = state.farRange || BOT_FAR_RANGE, half = state.goalHalfWidth || 3;
  const cooldown = Math.max(0, (bot.cooldown || 0) - dt);
  const dBall = Math.hypot(ball.x - bot.x, ball.z - bot.z);
  const dGoal = Math.hypot(targetGoal.x - bot.x, targetGoal.z - bot.z);
  let tx, tz, mode, kick = null;

  if (dBall >= farRange) {
    // defend: stand two metres in front of our goal line, lined up with the ball, kept inside the goal mouth width
    mode = 'defend';
    const inX = Math.sign((pitch.minX + pitch.maxX) / 2 - ownGoal.x) || 0, inZ = Math.sign((pitch.minZ + pitch.maxZ) / 2 - ownGoal.z) || 0;
    const alongX = Math.abs(pitch.maxX - pitch.minX) < Math.abs(pitch.maxZ - pitch.minZ); // goals sit on the short sides
    if (alongX) { tx = clamp(ball.x, ownGoal.x - half, ownGoal.x + half); tz = ownGoal.z + inZ * 2; } else { tz = clamp(ball.z, ownGoal.z - half, ownGoal.z + half); tx = ownGoal.x + inX * 2; }
  } else {
    mode = 'chase';
    const lead = clamp(dBall / (speed * 2), 0, .5); // aim a little ahead of a rolling ball
    tx = ball.x + (ball.vx || 0) * lead; tz = ball.z + (ball.vz || 0) * lead;
    if (dBall <= kickRange && cooldown === 0) {
      const wobble = ((rng() - .5) * 2) * .05; // up to about 3 degrees
      const dir = Math.atan2(targetGoal.x - ball.x, targetGoal.z - ball.z) + wobble;
      const shoot = dGoal <= shootRange;
      // in range: a charged shot, power rising with distance; out of range: a short tap pass toward the goal
      const charge = shoot ? clamp(.35 + .65 * (dGoal / shootRange), 0, 1) * .9 : 0;
      const k = kickVelocity(charge, dir, 0);
      kick = { power: k.power, dir, vx: k.vx, vz: k.vz, vy: k.vy, spin: k.spin }; mode = shoot ? 'shoot' : 'pass';
    }
  }

  // velocity toward the target, slowing in the last metre so the bot does not jitter on the spot
  const dx = tx - bot.x, dz = tz - bot.z, dist = Math.hypot(dx, dz);
  let vx = 0, vz = 0;
  if (dist > .05) { const s = Math.min(speed, dist / Math.max(dt, 1e-3)); vx = dx / dist * s; vz = dz / dist * s; }
  // never leave the pitch: drop any velocity component that would carry the bot over the edge this step
  const m = .3, nx = bot.x + vx * dt, nz = bot.z + vz * dt;
  if (nx < pitch.minX + m && vx < 0 || nx > pitch.maxX - m && vx > 0) vx = 0;
  if (nz < pitch.minZ + m && vz < 0 || nz > pitch.maxZ - m && vz > 0) vz = 0;
  return { vx, vz, kick, mode, cooldown: kick ? BOT_KICK_COOLDOWN : cooldown };
}
