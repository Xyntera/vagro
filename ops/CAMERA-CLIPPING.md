# Camera clipping: what was measured (2026-12-13)

The workstream carried this line: "camera fixes so buildings/trees/stage roofs don't hide the car (brief clipping during
camera moves still unfixed - smoother versions held back)". This records what was measured against it, and closes it with a
stated limit rather than a fix.

## Test

Named-building route. For one city: take the game's own camera-occluder list (`worldData.occluders`, the boxes the camera
collision already uses), pick the one nearest a main road, stand the player on that road beside it, put the player in a car,
drive the length of it with turns, and every animation frame ask one question: **is the camera point inside that box, or how
far outside is it?** The subject is a named mesh, not "any geometry" - two earlier versions of this test measured a proxy and
were withdrawn (see below).

## Result: the camera stays outside

| city | frames | distance driven | closest the camera came to the box | frames inside |
| --- | --- | --- | --- | --- |
| New York | 188 | 43.5 u | 2.02 u | 0 |
| Hong Kong | 310 | 9.2 u | 0.70 u | 0 |
| Tokyo | 333 | 8.7 u | 5.64 u | 0 |

Hong Kong is the decisive row: the camera came within 0.7 units of a 10.5 m building box and did not enter it. The camera
collision code (app.js:3324-3340: `cameraFootprintFraction` on foot, `occSegment` plus the `camMinDist` floor for a vehicle)
holds it outside.

## Limit of this instrument

It cannot reach the state the note names. The routes available here never carry the camera deep inside a building, so this
says "outside on a deliberate close pass", not "cannot happen". What it does not cover: stage roofs, trees, flying, boats,
taxi camera swings, and any city where the occluder list does not include the building that blocks the view.

## Two withdrawn measurements, recorded so they are not repeated

1. "28 of 36 frames occluded while walking in the open." The test asked whether anything lay on the line from the player to
   the camera. That line crosses the ground and merged world geometry, so it was "occluded" in an empty street. It measured
   a proxy, not the camera.
2. "72 of 1743 frames with the camera inside geometry while driving." The test asked whether anything lay within 3 units of
   the camera, and the player's own car sits in that line. The 0.23-unit minimum gap was the car's rear bumper. Excluding
   the player's vehicle and avatar, the same drive reported 0 of 655 frames.

The lesson both times: name the mesh.

## Kerala is retired on purpose; the kerala branches are dead weight (#388 note)

The spawn-slot path still orders slots around `kerala` (`7c52927`, 12 Dec: "kerala spawns at (-20, -216): order its
near-spawn slots from there"), and `PLACE_LL` and `CITY_AIRPORTS` still name it, but no client build can load that city:
`28f12c3` (8 Dec) rewrote the loader to the Hub, filtered it out of the travel list and out of the saved-last-city
fallback, and the client city bundle (`public/cities-lazy.js`, created 10 Dec by #205) contains no kerala at all.

So the kerala branches are deliberate dead weight, not a city one flag away from coming back. Main's decision, 14 Dec:
Kerala stays retired, it is not to be restored, and the branches are only to be cleaned up when there is genuinely
nothing else to do and never before a launch. Do not "fix" this by putting the city back.
