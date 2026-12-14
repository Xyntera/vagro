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

## The join card's camera collapsed onto the player (#389; fixed in #390, superseded by #392)

**Nothing below applies to any build after 1c916f1e.** What #390 fixed: the camera closed onto the player during the join card
and snapped back. What #392 changed underneath it: the pre-reveal avatar was moved to the real spawn, so the position that gave
the collapse its subject no longer exists. The numbers are kept as a record of a build that is gone, not as a test to re-run.

**These measurements were taken before #392 (1c916f1e) and the world they describe no longer exists.** Before that commit the
pre-reveal avatar stood at a placeholder (-18, -105) while play started the player at the city spawn (0, -17 in the hub), so
the card previewed a position nobody ever occupied and the camera's collapse to 0.37 m had a subject. #392 moves the avatar to
the real spawn as soon as the prebuild world is in, which removes that subject: the 0.37 m reading is not reproducible on any
build after it, and the numbers below should not be re-run against today's code as if they were a regression test.

What #390 fixed, and it is still the shape of the fix: while the join card was up the camera closed from 9.56 m to 7.44 m of
its desired position within one frame and snapped back the next, which put it 0.37 m from the player instead of the 10 m spawn
framing - flat sky with a hard black wedge of the avatar's own head on a phone, dark planes with a diagonal slab of sky at
1440x900. The counter on the transition clamp fired once, at load, 190 m out, and never during the card.

What the pre-#392 measurements recorded, for the record only: camera to player 27.5 m at 4 s, 6.7 m at 6 s, 0.37 m at 12 s;
same collapse at 1440x900; reproduced unthrottled and held to frame 720; ruled out `cam.dist` (10 throughout), `cam.pitch`
(.12), first person, the vehicle multiplier, speed, occluders (334 present in both states, the occlusion debug read zero) and
the transition clamp.

What a future reader should measure instead: the card frame against the post-tap frame on the same build. #392 made them the
same frame by construction, so the check is that the card shows the spawn, not that the camera holds a distance.
