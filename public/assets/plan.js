/* What loads before the player can play, and what waits until they are walking.
   The whole library is 46 models and 414.2KB gzipped, which is fine to pay once for thirty-seven cities but not on the
   critical path. The split is by category, not by guess: buildings and street furniture are what a city is made of, and one
   vehicle carries the scale of the road. Everything else - the rest of the vehicles, characters, props, signage, people -
   arrives after the first frame.

   The rule for the slice is that it must be enough for a complete-looking city on its own, and it is true by construction:
   the slice holds only what a spot the city publishes can actually place - street furniture and one vehicle - and a record a
   prop spot can offer is never in it. If the background fetch never lands, the player sees benches, lamps, hydrants, signs and
   a taxi from the library, the city's own buildings and trees, and no error about art. */
/* #427 Buildings are out of the critical slice until there is a plot for them to stand in. The city's own building fabric is
   a quarter system with block pitch, lanes and colliders, and there is no seam in it that takes an imported model yet, so the
   5,114 triangles of library buildings were loading before play and being drawn nowhere. Decided by main, 14 Dec: take them
   out of the slice rather than carry 217KB nothing draws. They stay in the manifest and in the background set, so a plot seam
   later is a one-line change here, not a re-conversion. */
export const SLICE_CATEGORIES = ['Street furniture'];

/* #438 vehicles are exempt from the palette tint, as a category in the data rather than a special case in the code. The taxi
   carries 0.62 grey and the multiply turned it into about 0.62/0.43/0.25 brown-orange; the authored grey is already the right
   value for a car under that sky, and a lighter multiply would wash the Quaternius street furniture the tint is actually for.
   Main's decision, 14 Dec. Any future vehicle inherits the exemption by being a vehicle. */
export const TINT_EXEMPT_CATEGORIES = ['Vehicles'];
/* one vehicle, chosen for scale and fit rather than size: the taxi is 1,584 triangles and reads as a road */
export const SLICE_VEHICLE = 'publictransport__Taxi';

/* the ids a prop spot can offer, taken from the spot map so the two lists cannot drift */
import { recordsForKind } from './place.js';
const PROP_OFFERED = new Set(recordsForKind('prop'));

const bytes = list => list.reduce((n, a) => n + (Number(a.bytes) || 0), 0);
const cats = a => (a && a.categories) || [];

/* A record a prop spot can offer is never in the slice, computed rather than listed: box_A and trash_A are categorised
   Street furniture and were therefore in both halves at once, which is how the slice came to fill every prop spot before play
   and the background half put a second model on each. The exclusion is by id from the spot map, so adding another prop record
   later cannot recreate the overlap. */
export function inSlice(a) {
  if (PROP_OFFERED.has(a.id)) return false;
  return SLICE_CATEGORIES.some(c => cats(a).includes(c)) || a.name === SLICE_VEHICLE || a.id === SLICE_VEHICLE;
}

/* the manifest is the source of truth; this only decides order, never membership */
export function planLibrary(manifest) {
  const assets = ((manifest && manifest.assets) || []).filter(a => a && a.status === 'shipped');
  const slice = [], rest = [];
  for (const a of assets) (inSlice(a) ? slice : rest).push(a);
  return { slice, rest, sliceBytes: bytes(slice), restBytes: bytes(rest), totalBytes: bytes(assets) };
}

/* a city's share of a plan: every record declares cities ["*"] today, but the field exists so a landmark can be one city */
export function forCity(plan, city) {
  const keep = a => (a.cities || ['*']).includes('*') || (a.cities || []).includes(city);
  return { slice: plan.slice.filter(keep), rest: plan.rest.filter(keep) };
}
