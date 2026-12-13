# Could the city build start behind the first card? (2026-12-13)

Measured, not shipped. The question: the load instrument puts the city build (2.3 to 2.8 s at 4x CPU) after the tap, and the
build is the one phase a better connection never shortens. If it could run while the player reads the card, that whole slice
leaves the wait.

## What gates the build today

The tap handler. `intro-skip.onclick` calls `enterWorld()`, which calls `loadCity(last)` for a saved account or
`loadCity('elysiumhub')` for a first visit; a new player's join path calls `loadCity(startCity)` at app.js:4701. Nothing else
gates it: the city is knowable before the tap (`localStorage.lk.lastCity`, else the Hub), and the city data is already
prefetched at card time by #205.

## What a speculative build costs the card

A prototype started `loadCity` at card time and reused it on the tap. Card frames while the build ran: 3 frames in about
3 seconds, median 483 ms, worst 983 ms. The build is one synchronous task, so the card is a static picture during it and a
tap that arrives then is queued and runs when it ends. Nothing throws; the card simply stops responding for the length of
the build.

## What it saves

Same rig, same throttled profile (CPU 4x, 1.6 Mbps, 150 ms), cold cache:

| | tap to playable |
| --- | --- |
| build starts at the tap (shipped) | 2,022 ms |
| build started at the card, reused by the tap | 532 ms |

So about 1.5 seconds leave the post-tap wait.

## Why it is not shipped

The prototype broke the game's own load bookkeeping: with the city built while the stage is not yet "play", the reveal frame
that records the play clock does not fire, so `_cityLoadMark.tPlay` stays zero and the load instrument - correctly - refuses
the run as invalid. Making the change safe means deciding what "playable" now means (the tap, not the reveal frame) and
updating every consumer of that mark, which is more than a move of when work happens.

It is a good next change, not a small one. The instrument's definition of playable was tightened to "stage is play AND no
city load in flight" as part of this work, so the next attempt measures the right thing from the start.
