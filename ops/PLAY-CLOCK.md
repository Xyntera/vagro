# What "playable" means, and who reads it (2026-12-13)

Written before any code moved, because the load work turned on this definition and the old one was wrong.

## The definition

**Playable means the player can press a direction and move, in a world that is fully there.** Not "the stage says play", and
not "the loading screen went away". Three things have to be true at once: the stage is `play`, no city load is in flight
(`state._cityBusy` false), and the world the player is standing in is the finished one.

## Who reads the old clock today, and what each should read now

| consumer | what it is today | what it should read |
| --- | --- | --- |
| `state._cityBusy` (app.js:432, 2644, 2719, 2885, 3811) | gates input, pings and rendering while a city loads | unchanged: true until the world is fully there. It is the closest thing to the definition the game already has |
| `state._cityReveal` + the frame loop at app.js:3800 | hides the loading screen, records the play clock, clears `_cityBusy` | unchanged in what it does, but it can no longer be the *only* place the clock is recorded, because a build started behind the card reveals before the player is in play |
| `mark.tPlay` / `window.__cityLoadSamples` (app.js:3803-3805) | the load telemetry: city-load start to reveal | the moment the player can actually move: stage `play` and `_cityBusy` false. If the city was prebuilt, that is the tap, not the reveal |
| `window.__earlyPlayAt` (app.js:5109) | a debug mark for the early-handoff path | unchanged |
| `worldInputOwned()` (app.js:2885) | true while a city is loading, so the pad does not move the player | unchanged, and it is what makes the new definition honest: the pad really is dead until `_cityBusy` clears |

**The one that decides the shape**: `mark.tPlay`. Every other consumer already keys off `_cityBusy`, which matches the new
definition. `tPlay` was recorded at the reveal frame because that used to be the same instant as "can move". Once a build can
run behind the card, those two separate, so the clock has to be recorded where the player becomes able to move - at the tap
- and the reveal frame only records it when no prebuild happened.

## What this does not change

Nothing about what the player sees. It is a definition, a place to record it, and a move of when the build runs.

## The prebuild, measured against the three requirements (2026-12-13)

A prototype started the build 800 ms after the card appeared, stilled the card's animations first, and reused the build on the
tap. Same profile as the load instrument: CPU 4x, 1.6 Mbps, 150 ms, cold cache.

| case | tap to playable |
| --- | --- |
| returning player, tap after the build finished | 169 ms |
| returning player, tap in the middle of the build | 184 ms |
| first visit, tap after the build finished | 1,143 ms |
| first visit, tap immediately (no build running) | 1,949 ms |

So the returning player's post-tap wait falls from about 2.0 s to about 0.2 s, and a first visit from 1.9 s to 1.1 s.

**Where it fails a requirement, and why that decides it.** Requirement one was that a tap must never feel dead: if the build is
running when the player taps, the button must acknowledge the tap immediately. It cannot. The build is one synchronous task,
so the browser cannot paint anything - not a pressed state, not a fade - until it ends. Measured: the card paints 3 frames in
about 2.5 seconds during the build, median 450 ms. A tap in the 800 ms to 2.5 s window is queued and handled when the block
ends, and the player sees nothing until then. That is precisely the "button does nothing for two seconds" the requirement
rules out.

A tap before 800 ms cancels the build and keeps today's path, so fast tappers are unaffected; a tap during the block is not.

**What would make it shippable**: a build that yields to the browser every so often, so a tap can paint its acknowledgement
between slices. That is the same structural change as the walkable-first-frame split - the one priced at three to five days -
and it is the reason this change is not in the game.

## The sample carries tap -> playable (#368)

`window.__cityLoadSamples` rows are `{ id, ms, tapMs, tapSource }`. `ms` is the build (city-load start to the first frame the
player can move); `tapMs` is the player's own wait, from the tap to that frame. The tap is the event's `timeStamp`, taken when
the input was dispatched, not when the handler ran: the build is one synchronous task, so a tap that arrives during it is
queued and its handler fires late, and timing from the handler would report a fast load on exactly the session that felt
dead. `tapSource` is `input` for a real tap, `boot-replay` for the early join the inline script replays after the bundle
arrives (it carries the player's real tap time, captured before the bundle existed), and `synthetic` for a rig's `.click()`.
If there is no trustworthy timestamp, `tapMs` is `null` rather than the handler's clock.
