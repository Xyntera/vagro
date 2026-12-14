# What a per-city split of the city chunk would cost

Written 14 Dec 2026, read-only analysis. Nothing here is built or measured as a saving; it is a cost estimate with the
failure surface named, so the decision can be made on facts rather than on the idea being tidy.

## The thing being split

The page must fetch 394KB of JavaScript before it can start (browser transfer sizes, measured on the live site):
`app.js` 161KB plus three static chunks of 97KB, 6KB and 126KB. The city data is the 97KB chunk. It is imported
**statically** by `app.js`, so it is on the critical path for every visitor, and the Hub itself is built by the same
builder from the same module - `loadCityBody` calls `buildCity(scene, id, ...)` for every non-Kerala city, and
`cities.js` defines `elysiumhub` beside the other 37. That is why deferring the chunk saves nothing on the tap path: the
first world a player stands in is built out of it.

## What is actually in the module

Source, `public/cities.js`, 506KB:

| part | bytes | kind |
| --- | --- | --- |
| `buildCity` and the rest of the builder | 227KB | shared code |
| `TOKYO_FAR` / `tokyoFarShore` | 107KB | shared code, Tokyo-specific data inside it |
| `cityAmbienceKind` | 68KB | per-city |
| `LM` (per-city landmark specs) | 35KB | per-city |
| `seeded`, `extrasNY`, facade helpers, `STYLE` | 46KB | shared code |
| `CITY_DEFS`, `CITY_AIRPORTS`, `LANDMARK_NAMES`, `LANDMARK_FACTS`, `CITY_ITEMS`, `STAGE_THEMES`, `FACADE` | 20KB | per-city |

Per-city data is about **124KB of 506KB, roughly a quarter**. The rest is code and shared constants that every city needs,
including the 107KB of Tokyo shoreline that is already city-specific but lives inside the shared half.

The built chunk is 296KB raw / 103KB gzip. If the source proportions survive minification, per-city data is therefore at
most about 25KB gzip of that 103KB. That is the ceiling on any saving, before subtracting the Hub's own share, which must
still ship up front. **This is an inference from source bytes, not a measurement of the minified chunk** - a source map
would settle it, and there is not one in the build.

## What a split would look like

- One file per city (38 including the Hub), each exporting that city's slice of the seven data maps plus its ambience
  case, with the builder code staying in a shared chunk that still ships up front.
- The Hub alone would need: the whole builder (227KB + 46KB of helpers and styles), `TOKYO_FAR` only if Tokyo's shoreline
  code cannot be separated from it, and the Hub's own entries in the data maps. Estimated initial chunk: about 380KB of
  the current 506KB source, so the initial download drops by roughly a quarter, not by half.
- The genuinely big win would be a different split: pull the 107KB of Tokyo shoreline out of the shared code, and/or
  shrink the 227KB builder. That is a code change with no new failure surface, unlike a per-city split.

## The failure surface, which is the part that matters

A per-city split turns one static import into up to 38 on-demand requests:

1. **Each city load becomes a network operation that can fail.** Today a city build can only fail on a bug. After a split,
   travelling to a city can fail because a file did not arrive. The catch added in #395 - which is currently defensive and
   unreachable in the shipped build, because the data is a static import - would become the live path, and it would be the
   path a phone on a train hits. That is the strongest argument for designing the split together with that catch rather
   than after it.
2. **A new waterfall.** Unless the next city's data is prefetched, the tap on a city now waits for a request that cannot
   start until the tap happens. `prefetchCities()` already starts the load while the join card is up, and a per-city split
   would need the same treatment for the likely next destination, or the change would make travel slower than today.
3. **Cache and version skew.** Each city file is a separate cache entry with its own hashed name. A deploy mid-session
   leaves a browser holding chunk names that no longer exist; #251 already fixed that for the current chunks by
   revalidating the dist directory, and the same rule would have to cover 38 new files.
4. **Partial data.** A city that arrives without its landmark facts, or with an older copy, is a state the builder does not
   have to consider today. It would need a rule: all-or-nothing per city, which the split can give by making each city one
   module.

## Recommendation

Do not do it for the bytes: the ceiling is about a quarter of one chunk, roughly 25KB gzip, and it buys a new failure
mode on the travel path for that. If the payload is the problem, the cheaper and safer first move is to look at what is
inside the 381KB of shared code - the 107KB of Tokyo shoreline and the 227KB builder - because that is where the bytes
actually are, and cutting it adds no request that can fail.

If the split is wanted anyway, for the reason that it makes the data-failure path real and per-city, then it belongs with
the #395 catch and a prefetch rule, in one change, not as a bundle-size change.
