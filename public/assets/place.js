/* Where an imported model goes, decided before anything is drawn.
   The city builder already decides where street furniture belongs: it walks a deterministic list of spots along the avenues
   and says "a bench goes here, a lamp goes there". This module answers the next question - which model fills that spot - and
   it answers it the same way for everyone: a hash of the city and the spot's position, never Math.random(), so two players in
   the same place see the same city and a reload does not reshuffle the street.

   A spot only takes a model that fits it. A bench spot takes street furniture; a building plot takes a building; a road-side
   spot may take a vehicle. Nothing is scaled: the scale is baked and a bench that arrives 2.25 m long is a bench. */

/* the categories a spot may draw from, in the order a spot prefers them */
const FITS = {
  bench: ['Street furniture'],
  bin: ['Street furniture'],
  lamp: ['Street furniture'],
  shelter: ['Street furniture'],
  sign: ['Signage'],
  building: ['Buildings'],
  vehicle: ['Vehicles'],
};

export function hash32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

/* stable pick: the same city and the same spot give the same model on every load and every device */
export function pickFor(spot, pool, city) {
  const fits = FITS[spot.kind] || null;
  const eligible = fits ? pool.filter(m => (m.categories || []).some(c => fits.includes(c))) : [];
  if (!eligible.length) return null;
  const h = hash32(city + '|' + spot.kind + '|' + Number(spot.x).toFixed(2) + '|' + Number(spot.z).toFixed(2));
  return eligible[h % eligible.length];
}

/* Fill what fits, and stop when the city's triangle budget for imported art would be exceeded: the budget is a ceiling on
   what a city draws, so a placement that would break it is skipped rather than shipped and measured later. */
export function planPlacements(city, spots, pool, maxTriangles) {
  const out = [];
  let tris = 0;
  for (const spot of spots || []) {
    const m = pickFor(spot, pool, city);
    if (!m) continue;
    if (maxTriangles && tris + (m.triangles || 0) > maxTriangles) continue;
    tris += m.triangles || 0;
    out.push({ x: spot.x, z: spot.z, yaw: spot.yaw || 0, kind: spot.kind, modelId: m.id, triangles: m.triangles || 0 });
  }
  return { placements: out, triangles: tris };
}
