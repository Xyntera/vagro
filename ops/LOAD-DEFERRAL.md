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

## Correction (same day, 2026-12-13)

The wire sizes above are gzip. The origin has served brotli at quality 9 since #61 (`content-encoding: br`, verified on the
live HTML, the stylesheet and every JS chunk), and brotli is 8-10% smaller on these files: `app.js` 159.6 KB, the world
chunk 96.4 KB, three.js 125.3 KB. The three JS files are **381 KB on the wire, not 419 KB**.

## Round trips, compression, the illustration, and what nothing needs yet (measured, live 377e8fd)

Profile for all of it: headless Chrome, CPU 4x, cold cache, 393x873; slow3g = 1.6 Mbps / 150 ms, fast3g = 4 Mbps / 60 ms.
Rig: `reqtrace.js` (a CDP request timeline plus in-page marks), which rejects a run whose marks are missing.

**1. Requests and serialisation.** 35 requests, 24 of them finish before the player can move; 521 KB on the wire before the
city load starts, 126 KB of it before the entry bundle is even requested. Everything that can be parallel is: the three
static chunks start within 3 ms of each other and the six boot API calls within 16 ms. Serialised on the network: document
to stylesheet (272 ms), `app.js` to its chunks (a 23 ms gap, so merging the four JS files into one buys about 23 ms), and
join to player/pickups/world (one round trip, 150 ms). Connection setup: TCP 125 ms plus TLS 64 ms for the document, and a
second full handshake (127 ms) opened just for the 1 KB manifest. Two connections in total.

The serialisation that costs time is not the network. The bundle is not requested until ~2.0 s, 1.6 s after the HTML
arrived, because the boot script holds it 900 ms on the small-device path and then waits for a paint.

**2. Compression.** Already brotli, nothing to gain. See the correction above.

**3. The intro illustration.** Already WebP (71,652 bytes, 800x534) and already off the card's path: requested at 868 ms
after the load event, finished at 1,434 ms, which is 585 ms before the bundle is requested. AVIF at matched quality would be
38 KB (q45) or 55 KB (q55), about 32 KB, and it would land in a window where the pipe is idle: worth 0 on the first frame,
so it is not done.

**4. Requests the first walkable frame never touches.** `favicon.png` 9.5 KB (a 64x64 PNG), `icon-192.png` 1.6 KB, the
manifest 1 KB plus its own TLS handshake, and six boot API calls (`/api/build` for the settings screen, `/api/voice-ice` for
voice chat's ICE servers, `/api/health`, `/api/privy/status` twice, `/api/districts`): 2.2 KB in total, all parallel, one
round trip. Nothing else: no fonts, no textures, no audio. Removing all of it saves about 12 KB and 60 ms of pipe, in
windows where the pipe is idle.

### The one change these measurements produced

A `<link rel="modulepreload" href="/dist/app.js" />` in the head. It fetches the bundle in parallel with the loading
screen's paint while the module is still added by the boot script after that paint, so nothing about the first screen
changes in kind.

**The mechanism is measured and certain.** On live the bundle's request moves from 2,019 ms to under 500 ms, and the
bundle is in memory at 1,677-1,840 ms, before the boot script adds the module at 2,162-2,237 ms. The download is now
completely hidden behind the 900 ms hold instead of following it.

**The end-to-end saving, measured five runs a side on live** (game's own play clock, `window.__cityLoadMark` t0 -> tPlay,
CPU 4x, cold cache, 393x873, slow3g 1.6 Mbps / 150 ms). The preload was removed, deployed, measured, and restored:

| | runs | mean | range |
| --- | --- | --- | --- |
| without the preload | 9,353 / 9,200 / 9,586 / 9,233 / 9,244 | 9,323 ms | 9,200-9,586 |
| with the preload | 8,354 / 9,077 / 8,969 / 7,916 / 8,092 | 8,482 ms | 7,916-9,077 |

841 ms on the means, and no after sample is above any before sample. The after side is the noisy one (1,161 ms of spread
against 386), so read it as "about 0.8 s, outside the noise on this sample, not by much". The controlled local pair, same
instrument without TLS, gave 8,941 / 8,958 ms before and 7,845 / 7,935 / 7,537 after.

An earlier version of this section said about 0.5 s, from a single baseline run at 8,586 ms that turned out to be low for
that build.

**It costs about 180 ms on the first paint on live** (660-732 ms to 840-940 ms), against 40 ms locally: the render-blocking
stylesheet queues behind the preload on the same pipe, and live adds TLS and a round trip that a local server does not have.

Shipped as #366 anyway, on the mechanism rather than the number: the bundle now arrives before it is needed, and a spinner
appearing 180 ms later on a throttled connection is a fair price for that.
