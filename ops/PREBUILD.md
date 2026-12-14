# Phase two: start the build behind the card

## The requirement (main, Dec 14 6:48am, verbatim)
"for a first visit, the wait must move behind the card. A player who is reading the card is not waiting, and a tap that lands them in a finished city is the whole point. So the numbers that decide it are tap-to-playable for a first visit and tap-to-playable for a returning player, not total load time... The one thing that fails the phase: a tap that does nothing visible."

## What exists today
- `public/index.html` has an inline boot script that can raise the onboarding card over the loading backdrop before the module arrives (`boot-early`), and it keeps an early tap as `window.__bootTapAt` for replay.
- `public/app.js`: the intro card's `#intro-skip` handler calls `noteTap(ev)`, then either `enterWorld()` (saved account) or `setStage('onboard')` -> `join()` -> `await loadCity(startCity)`.
- `loadCity(id)` builds the city AND reveals it: at the end of the build it runs `hideCityLoad(); state._cityBusy = false; setStage('play')`. There is no build-without-reveal path, so nothing can be built while the card is up without flipping the stage to play behind it.
- The build itself is already sliced (phase one, PR #374), so it yields frames between slices; that is what makes a painted acknowledgement possible at all.

## The change
1. `loadCity(id, opts)` with `opts.silent`: run the whole build, populate the scene and `worldData`, and stop before the reveal (`hideCityLoad`, `setStage('play')`, camera warm-up). Record `state._prebuilt = { id, gen }`.
2. `startPrebuild()`: called when the intro card is wired, not when it is tapped. Landing city = `lk.lastCity` when it is a real city, else `elysiumhub`. Store the promise; never start a second build for the same city.
3. `revealPrebuilt(id)`: if `_prebuilt.id === id`, do only the reveal steps; otherwise fall back to the normal `loadCity(id)`.
4. `enterWorld()` and `join()` call `await revealPrebuilt(startCity)` instead of `loadCity(startCity)`.
5. The tap's acknowledgement: on tap, set the button's own state text first and wait for two animation frames before any reveal work, so the ack is painted, not queued behind the build. If the prebuild is not finished, the ack must say so in words ("Finishing the city...") rather than sitting as a dead button.

## Open questions to settle before writing code
- What is on screen behind the intro card today? If the home screen already shows a live scene, the silent build will change what that backdrop looks like and that has to be checked frame by frame, not assumed.
- `cityLoadGen` / `cityLoadStop()`: a second `loadCity` bumps the generation and stops the first. The prebuild must be reused, never restarted, or the player pays twice.
- `applyDuskGrade`, `pruneSmallShadowCasters`, `dedupeMaterials` run after the build and before the reveal; they belong to the silent half.
- Failure path: a silent build that fails must not leave a half scene behind a card. Reuse `recordBuildFailure` and the existing fallback to the Hub.

## Measurements that decide it
Both taken on the same pass on the same machine, per ops/INSTRUMENTS rule:
- first-visit tap-to-playable, before and after;
- returning tap-to-playable, before and after;
- what a tap does while the build is still running (must be visible);
- card frame rate during the build.

## Attempt two, Dec 14 6:54am: the split is not enough on its own
Factored the tail (sky/fog/sun, spawn, camera, brand, ping, pollWorld, `_cityReveal`) into a `revealFn` closure and ran the build with `{silent:true}` at the onboarding card. Same crash as attempt one: `TypeError: Cannot read properties of null (reading 'groundY')`, and this time the load mark never even reached tPlay, so the throw is inside the build, not in the tail.

Where to look next: `loadCityBody` sets `worldData = null` before the build and assigns the new one after it. Several per-frame updaters read `worldData.groundY` directly (beach balls at app.js:1277/1323, sea foam at 1364-1370, pickups at 1493/1558, travellers at 1583/1651). During a normal load the frame loop is suppressed because the stage is not play and the loader is up; started at the onboarding card it is not, so a frame lands between `worldData = null` and the new world and reads through a null. Two candidate fixes, to be measured rather than guessed: keep the previous `worldData` alive until the new build is ready, or gate the frame loop on `state._cityBusy` for the whole silent build.

Not attempted yet, and needed before this ships: a silent build that fails must not leave a half scene behind a card (reuse recordBuildFailure and the Hub fallback), and the reuse path must be proven with `__prebuildUsed` on a first visit and on a returning visit.
