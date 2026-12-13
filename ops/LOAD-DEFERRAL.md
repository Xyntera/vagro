# What is in the download, and what a walkable first frame would cost (2026-12-13)

Two questions, both measured or estimated from the code, nothing changed.

## 1. What the bytes are

Exact per-module sizes from the bundler's metafile (`esbuild --metafile`, same flags as `build-local.sh`), and exact wire
sizes from the live origin with gzip.

| file | raw | on the wire | what it is |
| --- | --- | --- | --- |
| `dist/app.js` | 522 KB | 177 KB | the game: app.js 361 KB, GLTFLoader 43 KB, meshopt decoder 26 KB, discovery 20 KB, local map 18 KB, avatar 15 KB, outfits 10 KB, transit 7 KB |
| `dist/chunk-ZOOFD2XF.js` | 538 KB | 139 KB | three.js, the 3D engine |
| `dist/chunk-FXVATRIX.js` | 295 KB | 103 KB | the world: cities.js 240 KB, world.js 34 KB, city monuments 11 KB |
| `dist/chunk-TQV2F335.js` | 53 KB | 19 KB | the world map screen (already lazy - its own chunk means it is a dynamic import) |

**Deferrable, measured.** The per-city pickup tables (`CITY_ITEMS` in `public/cities.js`) are 60,468 minified bytes and
21,442 bytes on the wire - 20.3% of the city chunk, measured by building the same tree with that one table emptied. Those
tables are per city and the game loads one city at a time, so a build that fetched only the active city's items would defer
nearly all of that 21 KB. That is the single largest item that can move past first-move without changing the load order.

**Deferrable, sized but not yet split.** Inside `app.js`: the glTF loader and the meshopt decoder are 69 KB minified together
and are only needed when a model is loaded; discovery, the local map, avatar and outfits are 63 KB minified together and none
of them is needed for the first walkable frame.

**Not deferrable.** three.js (nothing renders without it) and the city builder itself (nothing to stand on without it).

## 2. What a walkable first frame before the whole city would cost

The city build is one synchronous call. At the moment the player can move, the game reads 42 fields of `worldData` for New
York, including 399 colliders, 334 occluders, 94 item spots, 16 places and 8 roads. Every one of those is produced inside
that single call.

For a player to be standing in a walkable world two seconds in, the build would have to be split into a first part that
produces the ground, the colliders, the spawn and the roads (they are already constructed first inside the function), and a
second part that produces buildings, landmarks, extras and side streets. Two things would then have to be true:

- the merge pass, which currently runs once over the finished group, would either have to run twice or leave late content
  unmerged, which raises draw calls;
- every consumer listed above would have to tolerate absent data for a second or two: the camera occlusion, the taxi grid,
  the pickups, the place labels, the minimap, and the side-street occupancy scan that reads the finished world.

**Estimate: three to five days of careful work, not a small change**, and every one of the 40 cities would need re-checking
because each has its own extras and landmark builders. It is a structural change to the one function that every city depends
on. It is not something to attempt the day before a returning-player test.

## Limit on both answers

The wire sizes are real. The timing context they belong to is the 4x CPU throttled profile in `ops/LOAD-TIMING.md`, which is
a stand-in for a mid-range phone, not a phone. Do not read any of this as "phones take thirteen seconds" - that number is for
that profile, and the real-phone number needs a real phone.

## Correction and the per-city question (measured 2026-12-13, later the same day)

The 21,442-byte figure for `CITY_ITEMS` above is wrong. Re-measured in a single script that builds the tree four ways and
diffs the gzipped city chunk each time, the honest numbers are:

| what was removed from `cities.js` | minified | gzip of the city chunk | saved |
| --- | --- | --- | --- |
| nothing (shipped) | 239,696 | 105,864 | - |
| `CITY_ITEMS` (both tables) | 204,095 | 93,823 | 12,041 |
| `CITY_DEFS` | 236,381 | 104,691 | 1,173 |
| every city table | 196,101 | 90,538 | 15,326 |

The earlier cut removed more than the item table, which is why it read 21 KB. The item labels are 12 KB of wire, 11.4% of the
city chunk.

**The chunk is mostly code, not data.** With every city table gone the chunk is still 90,538 bytes on the wire - 86% of it is
the builder code: the per-city extras and landmark functions, the geometry helpers and the shared city generator. So "ship
only the active city's data" can recover at most 15 KB of wire, about 3% of the 502 KB first load, because the expensive part
is code that every city runs rather than data that only one city needs.

**What a travel list actually needs**: id, name and landmark for all 40 cities. That is the `CITY_DEFS` table, 1,173 bytes of
wire in total - so a names-only table is trivial to ship and nothing at boot would need the full entries.

**Who reads all forty at boot**: the travel list (`Object.keys(CITY_DEFS)` at app.js:5212 and the fallback rows at 5430) and
the meet landmark list (app.js:1817). Both read only id, name and landmark. Everything else reads `CITY_DEFS[state.city]`, the
one city being built.

So a per-city split is structurally possible and small in payoff: the data is 15 KB, and splitting the 91 KB of builder code
per city would mean dynamic per-city modules, which is a refactor of the same function the walkable-first-frame estimate
priced at three to five days.
