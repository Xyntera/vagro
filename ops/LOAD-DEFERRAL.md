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
