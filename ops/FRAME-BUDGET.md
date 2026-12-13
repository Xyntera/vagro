# Which instrument answers which question (2026-12-13)

Two instruments measure what a city draws. They answer different questions, and on the evening of 2026-12-13 the
difference cost a table.

## `dev/frame-budget.mjs` - frame time and geometry during play, within one run

Median and p95 frame time during a 20 s walk and an 8 s drive, plus the draw calls and triangles sampled at the end. This is
the tool for "which cities are heavier than which" and for frame time at all, with the warning in its own header: the GPU is
software and the CPU is throttled, so the milliseconds are relative between cities, never phone numbers.

**It is not a cross-day regression check, and the reason is structural.** It reads `renderer.info` once, after a timed walk.
A faster machine walks further in those 20 seconds, so it ends up looking at different geometry, and the sample is not
independent of how fast the machine was that day. Measured on this box with the same profile and the same procedure:

- A full 40-city pass a day after the first one read **every city lower**: 13 to 67 fewer draw calls, 886 to 4,374 fewer
  triangles, and roughly half the walk median (delhi 500 -> 217 ms, istanbul 583 -> 250, newyork 450 -> 200). A uniform
  shift in the hardware-independent counts is the tell: the numbers are not the cities, they are the day.
- Two runs of the same city inside one afternoon differed by 1,672 triangles, 25 draw calls and a 1,533 ms median
  (`elysiumhub` ran first, before the shader warm-up had settled).

So a frame-budget table is a snapshot of a machine on a day. Reading a regression off it a week later would be reading noise.

## `dev/geometry-pose-probe.mjs` - geometry at a fixed pose, before and after a change

Loads each city and leaves the camera at the spawn pose, then samples draw calls and triangles three times, two frames
apart. Nothing moves, so nothing depends on frame rate.

- The three samples were **identical to the triangle in all 40 cities**, and a second run of the same commit reproduced the
  first exactly.
- A/B against the commit before the side streets, same box, minutes apart: 12 of 40 cities carried more triangles, 28 fewer.
  Worst: capetown +1,343 triangles and +25 draw calls, toronto +839 / +19, hongkong +807 / +17. Best: mumbai -2,515 / -30.
  Whole set 3,151,320 -> 3,137,078 triangles. Extremes after: 55,015 to 105,045 triangles, 92 to 259 draw calls.

That is the check to run before and after a change that touches city geometry. It is one pose per city, so it sees what the
spawn view draws, not the whole city, and it says nothing about frame time.

## What to do when a change lands

1. Run `node dev/geometry-pose-probe.mjs --out before.json` on the commit before the change and again after it, on the same
   machine, close in time. Compare per city, not the total: a city that gains 1,000 triangles while another loses 2,000 can
   hide in a sum.
2. Use `dev/frame-budget.mjs` only inside a single run, for frame time and for which cities are heavier than which.
3. If a city has to be compared to itself across days, do not use either table as it stands: the pose probe with the same
   commit on both days is the only honest version of that comparison.
