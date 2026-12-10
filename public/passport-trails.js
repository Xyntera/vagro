export const trails = [
  { name: 'Capital Explorer', cities: ['london', 'paris', 'berlin'] },
  { name: 'Pacific Explorer', cities: ['tokyo', 'sydney', 'auckland'] },
  { name: 'Atlantic Explorer', cities: ['newyork', 'rio', 'capetown'] }
];

const trailCities = new Set(trails.flatMap(trail => trail.cities));
const trailKey = playerId => 'vagro.trail.' + playerId + '.';

export function recordVisit(storage, playerId, city) {
  if (playerId && trailCities.has(city)) storage.setItem(trailKey(playerId) + city, '1');
}

export function trailProgress(trail, session, chainCities, visited) {
  const stops = trail.cities.map(city => ({
    city, collected: Boolean(session[city] || chainCities.includes(city) || visited(city))
  }));
  return { stops, count: stops.filter(stop => stop.collected).length, next: stops.find(stop => !stop.collected)?.city };
}

export function savedVisit(storage, playerId, city) {
  return Boolean(playerId && storage.getItem(trailKey(playerId) + city) === '1');
}

/* #211 has this explorer ever been in one of the trail cities? Used to keep the daily drop quiet for a brand-new player. */
export function anyVisit(storage, playerId) {
  if (!playerId) return false;
  const prefix = trailKey(playerId);
  try {
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(prefix) && storage.getItem(k) === '1') return true; }
  } catch { /* storage blocked */ }
  return false;
}
