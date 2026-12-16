/* The hub's standing point: the probe's candidate projected onto the landmark's arrival ring.

   One function, because two copies of this projection is how the probe went back to evaluating a point nobody stands at (#473):
   the client places the player here and the probe has to test the same point. Main, 12:56am on #473: "standing() in cities.js is
   a second copy of firstRunSpawn's projection ... call one from the other." */
export function standingPoint(x, z, ringR) {
  if (!(ringR > 0)) return { x, z };
  const dx = x - 0, dz = z + 26, d = Math.hypot(dx, dz) || 1;
  if (d <= ringR) return { x, z };
  const k = ringR / d;
  return { x: +(dx * k).toFixed(2), z: +(-26 + dz * k).toFixed(2) };
}

/* How far a point is from the landmark's own footprint boundary: 0 inside it, otherwise the gap in metres. The welcome trigger
   reads this rather than the distance to the plaza centre, so it fires where the collider actually stops the player. */
export function gapToBase(x, z, base) {
  if (!base) return Infinity;
  if (typeof base.r === 'number') return Math.max(0, Math.hypot(x - base.x, z - base.z) - base.r);
  const dx = Math.max(0, Math.abs(x - base.x) - (base.hw || 0));
  const dz = Math.max(0, Math.abs(z - base.z) - (base.hd || 0));
  return Math.hypot(dx, dz);
}

/* #600 two players arriving in the same city landed on the identical standing point, so the first second of a meeting was one
   body with a stranger's name on it. A player who has not moved yet steps aside once, away from a player standing in the same
   square metre - and only the one with the larger id steps, so exactly one of the pair moves, the first arrival keeps the point
   the spawn probe cleared, and two clients can never chase each other. */
export function stepAside(me, others, myId, gap = 1.9, reach = 1.6) {
  if (!me) return null;
  const mine = String(myId == null ? '' : myId);
  let near = null, nd = reach;
  for (const o of others || []) {
    if (!o || o.x === undefined || o.z === undefined) continue;
    if (mine && String(o.id == null ? '' : o.id) >= mine) continue; /* the smaller id keeps its ground */
    const d = Math.hypot(o.x - me.x, o.z - me.z);
    if (d < nd) { nd = d; near = o; }
  }
  if (!near) return null;
  let dx = me.x - near.x, dz = me.z - near.z;
  const m = Math.hypot(dx, dz);
  if (m < .05) { /* on the same square metre there is no direction to step back along: step along the hub's arrival ring instead */
    const tx = -(me.z + 26), tz = me.x, t = Math.hypot(tx, tz) || 1;
    dx = tx / t; dz = tz / t;
  } else { dx /= m; dz /= m; }
  return { x: +(me.x + dx * gap).toFixed(2), z: +(me.z + dz * gap).toFixed(2), from: +nd.toFixed(2) };
}
