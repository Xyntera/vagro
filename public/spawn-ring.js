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
