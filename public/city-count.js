/* #205: the landing share line counts the cities before /cities.js has been fetched (that file now
   loads after the join card paints). CITY_COUNT is the number every surface states, and it is the
   number of PLACES a player can travel to minus the ones that are not cities - named here, once, so
   nobody re-derives it from a keys() length again. tests/city-count.test.mjs holds it equal to
   public/cities.js CITY_DEFS minus these three, and tests/1624 holds every copy surface equal to it. */

/* WHAT IS NOT A CITY:
   elysiumhub      - the shared spawn plaza. A hub, not a place anyone lives.
   bogotadowntown  - an ANCHORED DISTRICT of bogota (La Candelaria), by its own definition in cities.js.
   lagosisland     - an ANCHORED DISTRICT of lagos (Lagos Island), likewise.
   Counting them would make the first sentence a stranger reads inflate the world by three, and the
   same stranger can check it by looking at the map. Being wrong in the flattering direction is still
   being wrong. kerala is not in this list because kerala is the region, not a city entry at all. */
export const NOT_A_CITY = ['elysiumhub', 'bogotadowntown', 'lagosisland'];

export const CITY_COUNT = 37;
