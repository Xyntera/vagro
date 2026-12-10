/* #205: the landing share line counts the cities before /cities.js has been fetched (that file now
   loads after the join card paints). CITY_COUNT must equal the number of keys in CITY_DEFS in
   public/cities.js; tests/city-count.test.mjs reads that file and fails if the two drift, so
   adding or removing a city cannot leave the share line saying the wrong number. */
export const CITY_COUNT = 40;
