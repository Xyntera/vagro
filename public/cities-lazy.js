/* #205: the city data is 509 KB decoded (145 KB gzip) and a player only needs it once a city is
   being built, so app.js imports these live bindings instead of /cities.js directly. The bindings
   start empty and are filled by loadCities(); a read before that resolves sees the empty default,
   so anything that needs city data must await loadCities() first (loadCity and meetJoin do).
   prefetchCities() starts the same import as soon as the join card paints, unawaited: if it lands
   before the player taps Play the city build pays nothing, and if it does not the existing loading
   bar is already up while it finishes. */
export let CITY_DEFS = {};
export let CITY_AIRPORTS = {};
export let LANDMARK_NAMES = {};
export let LANDMARK_FACTS = {};
export let CITY_ITEMS = {};
export let STAGE_THEMES = {};
export let cityAmbienceKind = () => null;
export let buildCity = async () => { throw new Error('city data not loaded yet'); };
/* #459 the spawn probe and the spawn camera must agree on where the camera rests, so the framing table is a live binding here
   like the rest of the city data. A read before loadCities() sees an empty map, and the probe falls back to the same defaults
   app.js uses. */
export let SPAWN_FRAMING = {};

let mod = null;
let pending = null;

export function loadCities() {
  if (mod) return Promise.resolve(mod);
  if (!pending) {
    pending = import('/cities.js').then(m => {
      CITY_DEFS = m.CITY_DEFS;
      CITY_AIRPORTS = m.CITY_AIRPORTS;
      LANDMARK_NAMES = m.LANDMARK_NAMES;
      LANDMARK_FACTS = m.LANDMARK_FACTS;
      CITY_ITEMS = m.CITY_ITEMS;
      STAGE_THEMES = m.STAGE_THEMES;
      cityAmbienceKind = m.cityAmbienceKind;
      buildCity = m.buildCity;
      SPAWN_FRAMING = m.SPAWN_FRAMING;
      mod = m;
      return m;
    }).catch(err => { pending = null; throw err; });
  }
  return pending;
}

/* Start the download + parse while the player is still reading the join card. Never awaited here:
   a failure is retried by the next loadCities() call, and the loading bar covers the wait. */
export function prefetchCities() {
  if (mod || pending) return;
  loadCities().catch(() => {});
}
