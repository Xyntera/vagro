/* The spot contract: every published spot is filled at most once, by exactly one half.

   The city publishes the spots it cleared. The slice fills the ones it has a record for before play; the background half then
   fills only the prop spots the slice left empty, with only the records a prop spot can take. Neither half may place a second
   model on a spot the other already filled.

   This lives in its own module because the defects it prevents lived in a seam - the slice and the background half are two
   pieces of code that must agree about one list - and a seam inside app.js is a seam no test can call. tests/434 counts
   placements per coordinate across this function and asserts the count is exactly one. */
import { planPlacements, recordsForKind } from './place.js';

export const SPOT_KEY = spot => spot.x + '|' + spot.z;

export function planCityArt(city, spots, plan, budget, view) {
  const slice = planPlacements(city, spots || [], plan.slice || [], budget, view);
  const filled = new Set(slice.placements.map(SPOT_KEY));
  const propSpots = (spots || []).filter(s => s.kind === 'prop' && !filled.has(SPOT_KEY(s)));
  const offered = new Set(recordsForKind('prop'));
  const bgPool = (plan.rest || []).filter(r => offered.has(r.id)).slice(0, propSpots.length);
  return { slicePlacements: slice.placements, sliceTriangles: slice.triangles, propSpots, bgPool, rejected: slice.rejected };
}
