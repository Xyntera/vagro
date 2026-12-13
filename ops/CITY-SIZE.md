# What a bigger city costs to build (2026-12-13)

Measured with `dev/city-size-probe.mjs`. The city generator is asked for a larger square through `setCitySize` in
`public/cities.js`; nothing in play calls it. Profile matches `dev/frame-budget.mjs`: headless Chrome, CPU throttled 4x,
393x873 at DPR 2.75, software GPU. The measured load is the second load at that size, because the first pays shader
compilation and allocator warm-up.

| city | size (half-width) | ground area | game load ms | peak JS heap MB | draw calls | triangles |
| --- | --- | --- | --- | --- | --- | --- |
| New York | 110 (shipped) | 1.00x | 1365 | 50.2 | 147 | 79,588 |
| New York | 165 | 2.25x | 1780 | 69.7 | 155 | 141,406 |
| New York | 220 | 4.00x | 2573 | 83.5 | 149 | 247,538 |
| Istanbul | 110 (shipped) | 1.00x | 1628 | 53.3 | 161 | 104,482 |
| Istanbul | 220 | 4.00x | 3762 | 107.5 | 142 | 384,716 |

## In one paragraph, for a decision

Four times the ground costs about three times the geometry and roughly double the memory: New York goes from 80,000 to
248,000 triangles and from 50 to 84 MB, Istanbul from 104,000 to 385,000 and from 53 to 108 MB. None of that is near a
crash. It is far below what a browser will hold in memory and far below what the graphics chip in a mid-range phone draws
in a frame, and the geometry is generated in the browser so a bigger map does not make the game download more. What a
player feels is the wait: the build went from about 1.4 to 2.6 seconds in New York and from 1.6 to 3.8 in Istanbul on a
deliberately slowed desktop, so an older phone would feel several seconds. The size at which a city stops being worth
loading is therefore not a memory wall, it is the point where that wait passes about five seconds on the slowest phone you
care about. Twice the ground is comfortably inside that. Four times is where the wait starts to be the thing a player
notices.

## What this cannot see

The heap is a desktop Chrome heap, not a phone heap. The graphics chip here is software. The player clamp, the taxi grid and
the pickup bounds still assume the shipped size, so a larger city here is a build-cost measurement, not a playable map. And
none of this says what a bigger city does to frame time once you are standing in it, which is a different measurement and
the earlier one (`dev/map-scale-probe.mjs`) found the frame cost of scale alone to be nil.
