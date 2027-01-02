/* #1711 CHAPTER ZERO, STEP THREE: THE WORLD THE GEOMETRY BECOMES.

   `chapter-gap.js` says where the ground, the holes, the ramps, the ledge and the pillar are. This turns that description into the
   thing the game already knows how to stand in: a THREE group for the meshes, colliders with real heights, and a ground function.

   It is deliberately NOT reachable yet. There is no menu entry and no URL that loads it, because the last step of the wiring is not
   the mesh - it is the player: the chapter is the first place where the surface under the player changes, and the player step
   assumes flat ground. Landing on the ledge and falling into a hole need the floor to reach `stepAir` and the colliders to stop
   blocking above their own height, and that touches every city (R1). Doing the mesh first and the player step second keeps each
   change small enough to check, and it keeps a half-working chapter out of the live build.

   The world it returns is the same shape `world.js` returns, so the rest of the client cannot tell the difference: group,
   colliders, itemSpots, places, stage, groundY, clamp, inWater. Anything it does not need is present and empty rather than absent,
   because a missing field is a throw in a code path nobody tested. */
import { Group, Mesh, MeshStandardMaterial, BoxGeometry } from '/vendor/three.module.js';
import { box, put } from '/world.js';
import { buildChapterArea, floorAt, AREA, HOLE_DEPTH } from '/chapter-gap.js';

const SLAB = 0.4;   /* the ground is a slab, so a hole reads as a hole with a floor under it rather than a missing polygon */
const EDGE = '#4b4f57';
const PATH = '#6f6a5e';
const STONE = '#8b8577';

export function buildChapter(scene) {
  const area = buildChapterArea();
  const group = new Group(); scene.add(group);

  /* the ground, drawn as the quads that are left when the holes are cut out */
  for (const q of area.ground) {
    const m = put(group, box(q.x1 - q.x0, SLAB, q.z1 - q.z0, PATH, { roughness: .95 }), (q.x0 + q.x1) / 2, q.y - SLAB / 2, (q.z0 + q.z1) / 2);
    m.receiveShadow = true;
  }

  /* each hole: its floor, its two end walls, and its ramp. The walls are visible faces of the drop, not blockers - nothing here is
     added to the collider list, which is what keeps the gap a hole the player can fall into rather than a wall they bump into. */
  for (const h of area.holes) {
    put(group, box(h.x1 - h.x0, SLAB, AREA.width, EDGE, { roughness: 1 }), (h.x0 + h.x1) / 2, -h.depth - SLAB / 2, 0);
    for (const x of [h.x0, h.x1]) put(group, box(0.3, h.depth, AREA.width, EDGE, { roughness: 1 }), x, -h.depth / 2, 0);
    const r = area.ramps.find(q => q.hole === h.id);
    if (r) {
      const run = r.zTo - r.zFrom, rise = r.yTo - r.yFrom;
      const ramp = put(group, box(h.x1 - h.x0, 0.25, Math.hypot(run, rise), STONE, { roughness: .95 }), (r.x0 + r.x1) / 2, (r.yFrom + r.yTo) / 2 - 0.1, (r.zFrom + r.zTo) / 2);
      ramp.rotation.x = -Math.atan2(rise, run);
      ramp.receiveShadow = true;
    }
  }

  /* the two surfaces the height lessons stand on, each a collider with its own top so the player step can tell a wall from a step
     once the on-foot height rule lands */
  const colliders = [];
  for (const p of area.platforms) {
    const w = p.x1 - p.x0, d = p.z1 - p.z0;
    const m = put(group, box(w, p.top, d, STONE, { roughness: .9 }), (p.x0 + p.x1) / 2, p.top / 2, (p.z0 + p.z1) / 2);
    m.castShadow = true; m.receiveShadow = true;
    colliders.push({ x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2, hw: w / 2, hd: d / 2, h: p.top, chapterPlatform: p.id });
  }

  return {
    group, colliders,
    itemSpots: [], places: [], clouds: [], butterflies: [],
    roads: [], roadAsphalt: [], roadGate: null,
    stage: { x: 0, z: 0, w: 0, d: 0, h: 0, ramp: 0 },
    airports: [], airport: null, ferry: null,
    chapter: true,
    /* the floor the player step will use: the area's own surface everywhere inside the strip, and ground level outside it, so a
       player who somehow leaves the strip does not fall through the world */
    groundY: (x, z) => { const f = floorAt(x, z); return f === null ? AREA.ground : f; },
    floorAt,
    clamp(x, z) {
      const half = AREA.width / 2 - 0.5;
      return [Math.max(0.5, Math.min(AREA.length - 0.5, x)), Math.max(-half, Math.min(half, z))];
    },
    inWater: () => false,
    inSwim: () => false,
    inSea: () => false,
    inSeaOpen: () => false,
    inPool: () => false,
    clampSwim: (x, z) => [x, z],
    spawn: { x: 2, z: 0 }
  };
}
