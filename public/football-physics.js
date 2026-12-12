// Football ball physics: pure functions, no DOM, no network, no storage. Units: 1 u = 1 m, seconds.
// y is the height of the ball centre above its resting height on the ground.
export const GRAVITY = 9.8, BOUNCE = .6, KICK_MIN = 11, KICK_MAX = 22, CHARGE_TIME = .9, CROSSBAR = 2.4;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// One step. Mutates and returns the ball {x,z,y,vx,vz,vy,spin}; adds .bounce (impact speed, 0 if none).
export function stepBall(b, dt) {
  b.bounce = 0;
  const air = b.y > 0 || b.vy > 0;
  if (air) {
    const nextHeight = b.y + b.vy * dt - .5 * GRAVITY * dt * dt;
    if (nextHeight > 0) {
      b.y = nextHeight;
      b.vy -= GRAVITY * dt;
    } else {
      const impact = Math.sqrt(b.vy * b.vy + 2 * GRAVITY * b.y);
      const afterImpact = Math.max(0, dt - (b.vy + impact) / GRAVITY);
      b.y = 0;
      b.vy = 0;
      if (impact > 1.2) {
        b.bounce = impact;
        b.vy = impact * BOUNCE;
        b.y = Math.max(0, b.vy * afterImpact - .5 * GRAVITY * afterImpact * afterImpact);
        b.vy -= GRAVITY * afterImpact;
        b.vx *= .92; b.vz *= .92; b.spin *= .6;
      }
    }
  }
  const sp = Math.hypot(b.vx, b.vz);
  if (sp > 1e-4) {
    // curve: sideways pull, strongest in the air, proportional to speed
    const pull = b.spin * sp * .06 * dt;
    const ox = b.vx; b.vx += (b.vz / sp) * pull; b.vz -= (ox / sp) * pull;
  }
  const grounded = b.y === 0 && b.vy === 0;
  const drag = Math.exp(-dt * (grounded ? .35 : .12));
  b.vx *= drag; b.vz *= drag;
  if (grounded) { // rolling friction: steady slow-down so the ball comes to rest
    const s = Math.hypot(b.vx, b.vz), cut = Math.min(s, 2 * dt);
    if (s > 1e-4) { b.vx -= b.vx / s * cut; b.vz -= b.vz / s * cut; }
    if (Math.hypot(b.vx, b.vz) < .05) { b.vx = 0; b.vz = 0; }
  }
  b.spin *= Math.exp(-dt * (grounded ? 3 : .7));
  b.x += b.vx * dt; b.z += b.vz * dt;
  return b;
}

// Kick from a held charge (seconds). A tap is a ground pass; holding adds power and loft.
// turnRate (rad/s, positive = turning toward increasing dir) bends the shot.
export function kickVelocity(chargeSeconds, dir, turnRate = 0) {
  const c = clamp((chargeSeconds || 0) / CHARGE_TIME, 0, 1);
  const tap = c < .1;
  const power = tap ? KICK_MIN : KICK_MIN + (KICK_MAX - KICK_MIN) * c;
  return { vx: Math.sin(dir) * power, vz: Math.cos(dir) * power, vy: tap ? 0 : 1 + 5 * c, spin: clamp(turnRate * .9, -3, 3), power, charge: c };
}

// Shortest signed angle difference b - a.
export const angleDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
