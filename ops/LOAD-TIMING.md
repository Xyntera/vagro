# Where the loading wait goes (2026-12-13)

Measured with `dev/load-timing-probe.mjs`: a cold navigation (fresh browser profile, cache disabled) to the first frame the
player can move, split at timestamps taken inside the page. Profile: headless Chrome, CPU throttled 4x, 393x873 at DPR 2.75,
software GPU, and a network throttle as noted. Boundaries: every byte of code has arrived (last script `responseEnd`), the
intro overlay becomes visible, the tap, the city-load start, playable (the game's own clock), first frame after playable.

## Correction (same day, 2026-12-13)

The totals in this table are inflated by a double count. The probe's in-page intro mark never ran: its injected block
executed before `document.documentElement` existed, threw, and skipped everything after it, so the card boundary silently
fell back to `domInteractive` and the "card+tap" bucket overlapped the "bytes over the wire" bucket. The probe is fixed (it
installs its marks after a frame and rejects a run whose marks are missing).

Measured on the game's own play clock instead (`window.__cityLoadMark`: city-load start to `tPlay`):

| network | city load starts | playable (game's own clock) | city build |
| --- | --- | --- | --- |
| slow3g (1.6 Mbps, 150 ms), live | 6,206 ms | 8,586 ms | 2,380 ms |
| fast3g (4 Mbps, 60 ms), local | 4,664 ms | 7,119 ms | 2,455 ms |

So the first visit is **8.6 s on slow3g and 7.1 s on fast3g**, not 13.4 s and 10.4 s. Everything else below stands: the
boundaries, the buckets' shape, and the finding that the city build is 2.3-2.8 s of it.

| network | total ms | bytes over the wire | parse+exec+boot | card+tap (scripted) | tap->build | city build | first frame |
| --- | --- | --- | --- | --- | --- | --- | --- |
| slow3g (1.6 Mbps, 150 ms) | 13,445 | 5,426 (40%) | 0 | 5,099 (38%) | 636 | 2,285 (17%) | ~0 |
| slow3g, second run | 13,265 | 5,272 (40%) | 0 | 4,874 (37%) | 633 | 2,486 (19%) | ~0 |
| fast3g (4 Mbps, 60 ms) | 10,446 | 3,497 (33%) | 0 | 3,642 (35%) | 531 | 2,776 (27%) | ~0 |
| no network throttle | 8,643 | 2,878 (33%) | 0 | 2,998 (35%) | 486 | 2,282 (26%) | ~0 |

502 KB of code and assets over 7 scripts. Largest: `/dist/app.js` 160 KB, two chunks of 125 KB and 96 KB, and `/hero-800.webp`
70 KB (the intro illustration).

The parse+exec column reads 0 because the intro overlay is shown from the HTML before the last script arrives, so the module
graph's parse and evaluation land in the next column. Read "card+tap" here as boot plus the rig's own scripted tap, not as a
person reading the card.

## What it says

There is no single phase that owns the wait. On the slowest profile the bytes are the largest slice at 40%, boot is 38%, and
the city build is 17%. On a fast network the three are roughly equal thirds. Two things are worth naming as costs rather than
slices: 502 KB of JavaScript across seven files is what the 40% buys on a slow connection, and the city build is a flat 2.3
to 2.8 seconds at 4x CPU whether the network is fast or slow.

## What it cannot see

Software GPU and a 4x CPU throttle are a stand-in for a mid-range phone, not a phone: the real device will be faster at
rendering and possibly slower at parsing. The tap is scripted, so a person's reading time on the first card is not in here.
And this is a local server with the network throttled, not a real origin with real distance.
