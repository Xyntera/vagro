/* What loads before the player can play, and what waits until they are walking.
   The whole library is 46 models and 414.2KB gzipped, which is fine to pay once for thirty-seven cities but not on the
   critical path. The split is by category, not by guess: buildings and street furniture are what a city is made of, and one
   vehicle carries the scale of the road. Everything else - the rest of the vehicles, characters, props, signage, people -
   arrives after the first frame.

   The rule for the slice is that it must be enough for a complete-looking city on its own. If the background fetch never
   lands, the player sees a city with buildings, benches and a taxi, and no error about art, because nothing about the art
   is missing that they would notice. */
/* #427 Buildings are out of the critical slice until there is a plot for them to stand in. The city's own building fabric is
   a quarter system with block pitch, lanes and colliders, and there is no seam in it that takes an imported model yet, so the
   5,114 triangles of library buildings were loading before play and being drawn nowhere. Decided by main, 14 Dec: take them
   out of the slice rather than carry 217KB nothing draws. They stay in the manifest and in the background set, so a plot seam
   later is a one-line change here, not a re-conversion. */
export const SLICE_CATEGORIES = ['Street furniture'];
/* one vehicle, chosen for scale and fit rather than size: the taxi is 1,584 triangles and reads as a road */
export const SLICE_VEHICLE = 'publictransport__Taxi';

const bytes = list => list.reduce((n, a) => n + (Number(a.bytes) || 0), 0);
const cats = a => (a && a.categories) || [];

export function inSlice(a) {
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
