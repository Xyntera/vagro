// #49 meet at the landmark: shareable deep link /play?city=<id>&at=<landmark slug>.
// Pure module: no DOM, no imports — unit-tested in tests/meet-link.test.mjs.

/* The landmark square sits at (0, -26) in every landmark city (cities.js places
   { name: null, x: 0, z: -26, r: 20 }); the local map already lists it, so the
   deep link can point the map bearing at it with chooseTarget. */
export const MEET_SPOT = { x: 0, z: -26 };

/* Parse a meet link. landmarks maps city id -> its landmark slug (CITY_DEFS slug,
   only for cities that also have a LANDMARK_NAMES entry).
   Returns { city, at } (at null when only ?city was given), or null when the link
   is bad: unknown city, or a present-but-unknown landmark — a bad link is ignored
   whole, and the game starts normally. Case/whitespace tolerant. */
export function parseMeetLink(search, landmarks) {
  let city = '', at = '';
  try {
    const q = new URLSearchParams(search || '');
    city = (q.get('city') || '').trim().toLowerCase();
    at = (q.get('at') || '').trim().toLowerCase();
  } catch { return null; }
  if (!city || !landmarks || !landmarks[city]) return null;
  if (!at) return { city, at: null };
  if (at !== String(landmarks[city]).toLowerCase()) return null;
  return { city, at };
}

/* Build the shareable link for a city landmark. origin is location.origin. */
export function meetLinkUrl(origin, city, slug) {
  return origin + '/play?city=' + encodeURIComponent(city) + '&at=' + encodeURIComponent(slug);
}
