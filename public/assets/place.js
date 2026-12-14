/* Where an imported model goes, decided before anything is drawn.
   The city builder already decides where street furniture belongs: it walks a deterministic list of spots along the avenues
   and says "a bench goes here, a lamp goes there". This module answers the next question - which model fills that spot - and
   it answers it the same way for everyone: a hash of the city and the spot's position, never Math.random(), so two players in
   the same place see the same city and a reload does not reshuffle the street.

   A spot only takes a model that fits it. A bench spot takes street furniture; a building plot takes a building; a road-side
   spot may take a vehicle. Nothing is scaled: the scale is baked and a bench that arrives 2.25 m long is a bench. */

/* Which record fills which spot kind, by id. The city's vocabulary is finer than the library's categories - seven records
   share "Street furniture" - so a category match cannot tell a bench from a dumpster, and the first version of this file
   filled a bench spot with a streetlight and a fire hydrant. A spot kind now names its record, and a kind with nothing right
   for it gets null: the city keeps its own object and the library contributes nothing there. The library must never make a
   place worse than the city already had it. Main, 14 Dec. */
export const SPOT_RECORD = {
  bench: 'kaykit-city-builder-bits/bench',
  lamp: 'kaykit-city-builder-bits/streetlight',
  bin: 'kaykit-city-builder-bits/dumpster',
  hydrant: 'kaykit-city-builder-bits/firehydrant',
  shelter: 'publictransport/publictransport__Bus',
  sign: 'city-kit-roads/road-sign-street',
  vehicle: 'publictransport/publictransport__Taxi',
  tree: null, /* nothing in the library is a tree: the city's own tree stays */
};

export function hash32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

/* The record for a spot kind, or null when the library has nothing right for it. Never a substitute from another
   category: a bench spot with no bench record keeps the city's own bench. */
export function recordFor(spot) {
  const id = SPOT_RECORD[spot && spot.kind];
  return id || null;
}

/* stable pick: the same city and the same spot give the same model on every load and every device. Kept for the case where
   one kind maps to several records later; today every kind maps to exactly one id, so this returns it or nothing. */
export function pickFor(spot, pool, city) {
  const id = recordFor(spot);
  if (!id) return null;
  const m = (pool || []).find(x => x.id === id);
  if (!m) return null; /* the record is not loaded in this half: the city keeps its own object rather than a stand-in */
  return m;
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
