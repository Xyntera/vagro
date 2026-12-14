# The five phases of a city load, and the two rules that keep them honest

Every defect found on 14 December had the same shape: a consumer acting on a value from an earlier phase. This is the map, so
the next one is visible before it ships.

## The phases

| | phase | what it knows | what it does not know yet |
| --- | --- | --- | --- |
| **A** | core descriptor | geometry, roads, the plaza, the landmark, the first spots | the post-pass furniture, the merge, the probed spawn |
| **B** | post-pass | side streets, road gate, clothing venue, fountain, bandstand, monument, parked vehicles | the merge, the spawn probe, anything the library mounts |
| **C** | mergeStatic | the merged mesh the renderer draws and the probe tests | — |
| **D** | spawn probe | where the camera can stand without something in the corridor | the library art |
| **E** | art mount | the spots, the slice, and six seconds later the background half | anything that changes after the mount |

## The two rules

**At a boundary, either re-read or reconcile.** A value carried across a phase boundary is a claim about a world that has since
changed. Re-read it from the finished world, or reconcile the thing that used it. Do not assume the earlier reading still holds.

**A channel between phases carries a version, or it carries a lie.** `globalThis.__vagroLibrarySpots` is written at A, rewritten
at D, and read at E. It now carries `__vagroLibrarySpotsGen`, and the mount refuses a list from another generation
(`__libSpotsRefused` records the refusal).

## Today's seven instances

1. **The early hand-off spawn.** The player was put down from A's descriptor while D chose a different spawn. Fixed by
   reconciling after the build (`__spawnMoved`).
2. **The probe's camera distance.** D cleared a cylinder 8.85 m behind the avatar - the hub's arm - in every city, while an
   ordinary city rests at 15 to 24 m. Eleven metres of the sight line were never tested. Fixed by reading `SPAWN_FRAMING`.
3. **The spot clearance.** Spots were cleared around the pre-probe spawn, so a library lamp could stand where the probe then
   chose to put the camera. Fixed by re-applying the clearance at D.
4. **The landmark collider.** The collider was a disc circumscribing a base, so a player stopped 6.6 m short of a wall in Lima
   and 4.0 m in Paris. Fixed by taking the box from the geometry, and a disc when the base is round.
5. **The height cap.** The cap read the base union, so a landmark whose tallest geometry starts above 2.4 m skipped the cap
   entirely (Athens: plinth 3.0 m against a temple 15.3 m). Fixed with two boxes: silhouette for the cap, base for the footprint.
6. **The traveller.** Its avoidance skipped anything without a numeric radius, so a landmark that became a box was invisible to
   it. Fixed by branching on `hw`/`hd` the way the player collision already does.
7. **The player inside a post-pass collider.** B adds colliders after play has started, so a player who walked during that window
   could be standing inside one. Fixed by the post-build push-out (`__pushedOut`).

## What a rig can read

`__libSpotsRefused`, `__spawnMoved`, `__pushedOut`, `__spawnProbe` (via the world), `__libBgResult`, `__libColliderFailed`,
`__libFailedWhy`, `__camRest`. Each is a fact a test or a rig can assert on rather than a silence.
