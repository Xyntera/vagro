# How the imported library is placed, and what is guaranteed

## The map

A spot kind names its record. There is no category pool, because the city's vocabulary is finer than the library's: seven
records share "Street furniture", so a category match put a streetlight where a bench belongs and a fire hydrant on a bench
spot. A kind with nothing right for it places **nothing**, and the city keeps its own object.

| spot kind | record |
| --- | --- |
| bench | kaykit-city-builder-bits/bench |
| lamp | kaykit-city-builder-bits/streetlight |
| bin | kaykit-city-builder-bits/dumpster |
| hydrant | kaykit-city-builder-bits/firehydrant |
| shelter | publictransport/publictransport__Bus (a bus is the wrong object for a shelter; the spot stays empty until a shelter exists) |
| sign | city-kit-roads/road-sign-street |
| vehicle | publictransport/publictransport__Taxi |
| prop | box_A, box_B, trash_A, barrel, signpost, TrafficCone, Trashcan, Chair, Table - the background set's clutter |
| tree | nothing. The library has no tree. |

The spots themselves are the city's: `cities.js` walks its avenues, clears each position against roads, water, the plaza,
colliders and other places, and hands over only the ones that survive. The library never invents a position.

## The structural guarantee: a late arrival cannot displace anything

The slice carries street furniture and one vehicle. Every record a **prop** spot can take is in the **background** set, so:

- the slice cannot fill a prop spot, because it holds none of the records a prop spot offers;
- the background half only fills a prop spot that is still empty when its model arrives, taking the next one off the list;
- therefore no model that arrives late can overwrite something the player is already looking at.

That is a property of the data and the order of operations, not a rule someone has to remember. It is asserted in
`tests/410-library-place.test.mjs` (a prop spot with nothing loaded places nothing) and in
`tests/413-library-wiring.test.mjs` (the background plan is filtered to prop records and sliced to the number of free spots).

## What is deliberately not placed

- **Buildings** (8 records in the background set). The city's buildings are a quarter system - theme per city, block pitch,
  lane widths, a promenade keep-clear, per-block colliders - and there is no point in it where a plot is free. They stay in
  the manifest and in the plan so the gap is visible; a plot seam later is a change here, not a re-conversion.
- **Characters and people** (8 records). Two of the mini-characters are T-posed and the blocky set cannot move. A figure
  standing still in a street is worse than an empty spot. They come back when they animate, and as people who walk rather
  than props that stand.
- **Trees.** Nothing in the library is one.

## What it costs

The slice is 12 records, 109,944 raw bytes (about 50KB gzipped), loaded before play. The background fetch asks only for the
records a free prop spot can take - at most four in a city - so it does not pay for the 660KB it cannot place.
