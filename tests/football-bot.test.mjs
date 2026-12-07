import test from 'node:test';
import assert from 'node:assert/strict';
import { botStep, BOT_SPEED } from '../public/football-bot.js';
import { stepBall, KICK_MIN, KICK_MAX } from '../public/football-physics.js';

const pitch = { minX: -11, maxX: 11, minZ: -16, maxZ: 16 };
const base = o => Object.assign({ ball: { x: 0, z: 0, vx: 0, vz: 0 }, bot: { x: 6, z: -8, cooldown: 0 }, ownGoal: { x: 0, z: -16 }, targetGoal: { x: 0, z: 16 }, pitch }, o);
const mid = () => .5;
const sim = (st, secs, dt = 1 / 30, rng = mid) => { // integrate the bot (and a rolling ball) like the match would
  let maxSpeed = 0, kicks = [];
  for (let t = 0; t < secs; t += dt) {
    const o = botStep(st, dt, rng); maxSpeed = Math.max(maxSpeed, Math.hypot(o.vx, o.vz));
    st.bot.x += o.vx * dt; st.bot.z += o.vz * dt; st.bot.cooldown = o.cooldown;
    if (o.kick) { kicks.push({ t, ...o.kick }); st.ball.vx = o.kick.vx; st.ball.vz = o.kick.vz; }
    const b = { x: st.ball.x, z: st.ball.z, y: 0, vx: st.ball.vx, vz: st.ball.vz, vy: 0, spin: 0 }; stepBall(b, dt); Object.assign(st.ball, { x: b.x, z: b.z, vx: b.vx, vz: b.vz });
    assert.ok(st.bot.x >= pitch.minX && st.bot.x <= pitch.maxX && st.bot.z >= pitch.minZ && st.bot.z <= pitch.maxZ, 'bot left the pitch at t=' + t.toFixed(2));
  }
  return { maxSpeed, kicks };
};

test('chases: reaches a stationary ball within a few seconds', () => {
  const st = base({ ball: { x: -5, z: 4, vx: 0, vz: 0 } });
  let reached = null;
  for (let t = 0; t < 8 && reached === null; t += 1 / 30) { const o = botStep(st, 1 / 30, mid); st.bot.x += o.vx / 30; st.bot.z += o.vz / 30; st.bot.cooldown = o.cooldown; if (Math.hypot(st.ball.x - st.bot.x, st.ball.z - st.bot.z) < 1.6) reached = t; }
  assert.ok(reached !== null && reached < 6, 'reached at ' + reached);
});
test('never exceeds the walking speed limit', () => {
  const r = sim(base({ ball: { x: -9, z: 14, vx: 0, vz: 0 } }), 6);
  assert.ok(r.maxSpeed <= BOT_SPEED + 1e-9, String(r.maxSpeed));
  assert.ok(botStep(base({ speed: 99 }), 1 / 30, mid).vx ** 2 + botStep(base({ speed: 99 }), 1 / 30, mid).vz ** 2 <= BOT_SPEED ** 2 + 1e-9);
});
test('shoots toward the player goal when in range, with a legal kick power', () => {
  const st = base({ ball: { x: 1, z: 6, vx: 0, vz: 0 }, bot: { x: 1.5, z: 5.5, cooldown: 0 } });
  const o = botStep(st, 1 / 30, mid);
  assert.equal(o.mode, 'shoot'); assert.ok(o.kick);
  assert.ok(o.kick.vz > 0, 'ball goes toward +z goal'); assert.ok(Math.abs(Math.atan2(o.kick.vx, o.kick.vz) - Math.atan2(0 - 1, 16 - 6)) < 1e-9);
  assert.ok(o.kick.power >= KICK_MIN && o.kick.power <= KICK_MAX);
});
test('out of shooting range it only taps the ball toward the goal, and waits out the cooldown', () => {
  const st = base({ ball: { x: 0, z: -8, vx: 0, vz: 0 }, bot: { x: 0, z: -8.5, cooldown: 0 } });
  const a = botStep(st, 1 / 30, mid); assert.equal(a.mode, 'pass'); assert.ok(a.kick.power <= KICK_MIN + 1e-9);
  st.bot.cooldown = a.cooldown; const b = botStep(st, 1 / 30, mid); assert.equal(b.kick, null);
});
test('defends the goal line when the ball is far: lines up with it, inside the goal mouth', () => {
  const st = base({ ball: { x: 9, z: 15, vx: 0, vz: 0 }, bot: { x: -6, z: 0, cooldown: 0 } });
  const o = botStep(st, 1 / 30, mid); assert.equal(o.mode, 'defend'); assert.equal(o.kick, null);
  sim(st, 12);
  assert.ok(Math.abs(st.bot.z - (-14)) < .2, 'two metres off the line, z=' + st.bot.z);
  assert.ok(Math.abs(st.bot.x - 3) < .2, 'clamped to the goal mouth, x=' + st.bot.x);
});
test('keeps within the pitch over a long random run, even with the ball outside', () => {
  let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const ball of [{ x: 30, z: 40 }, { x: -25, z: -30 }, { x: 11, z: 16 }]) {
    const st = base({ ball: { ...ball, vx: 0, vz: 0 }, bot: { x: 10.9, z: 15.9, cooldown: 0 } }); const r = sim(st, 20, 1 / 30, rng);
    assert.ok(r.maxSpeed <= BOT_SPEED + 1e-9);
  }
});
test('same inputs and rng give the same output (pure)', () => {
  const st = base({ ball: { x: 2, z: 3, vx: 1, vz: 0 } });
  assert.deepEqual(botStep(st, 1 / 30, mid), botStep(st, 1 / 30, mid));
});
