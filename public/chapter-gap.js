/* #1711 CHAPTER ZERO, STEP TWO: THE GAP AND THE FIVE COLLECTIBLES.

   The brief's rule: the gap is a hole in the ground with a drop you can see, never a wall. A hole teaches and a wall blocks, and
   if the player needs a sentence to know what to do the geometry is wrong. So this file is geometry and nothing else - no copy, no
   prompts, no chapter name (the name is the user's call and stays out of the code).

   Every number here is derived from the arc measured in a browser on 3 Jan, not from taste: peak 1.015 m, and 0.68 s of game time
   in the air from flat ground. The reach below is horizontal distance at a given speed over the air time the real integrator gives
   from a given height, so a gap is "jumpable" here only if the player's own physics can cross it.

   The five, in the brief's teaching order:
     1 on the walking line, at eye level      walk into it
     2 across the first gap                   jump for distance
     3 on the ledge                           jump for height
     4 across the wide gap                    chain a jump from height
     5 on the pillar, visible from the start  read the space, not the prompt */

const { stepAir, jumpFrom } = require('./jump.js');

/* the shipped speeds, read from the player step rather than chosen: walk 5.4 m/s, run 8.4 m/s (#1583e). If either changes, the
   reach changes with it and the pins in tests/1711 fail rather than the chapter quietly becoming impossible. */
const SPEED = { walk: 5.4, run: 8.4 };

/* the arc, integrated the way the game integrates it: 20 ms substeps, because a single 50 ms step loses 9 cm of height (1.006 m
   at 20 ms against 0.915 m at 50 ms) and the gap would then be built from a height the player never reaches. */
const SUBSTEP = 0.02;
function airTimeFrom(fromAlt) {
  let s = { alt: Number(fromAlt) || 0, vy: jumpFrom(true) }, t = 0;
  for (let i = 0; i < 4000; i++) { s = stepAir(s, SUBSTEP); t += SUBSTEP; if (s.grounded && t > 0.05) break; }
  return t;
}
function peakFrom(fromAlt) {
  /* `alt` is height above the surface under the player, which is what stepAir integrates - NOT absolute height. So the peak is
     always relative to the floor the player left, and the hole's depth is compared against it rather than folded into it. */
  let s = { alt: Number(fromAlt) || 0, vy: jumpFrom(true) }, p = 0;
  for (let i = 0; i < 4000; i++) { s = stepAir(s, SUBSTEP); p = Math.max(p, s.alt); if (s.grounded) break; }
  return p;
}
function reach(speed, fromAlt) { return speed * airTimeFrom(fromAlt); }

/* the chapter area, in its own local metres: +x is forward along the walking line, y is up. Nothing here is placed in a city yet;
   the area is a separate zone so that the open world's first minute cannot change because a chapter was built next to it (R1). */
const AREA = { length: 30, width: 14, ground: 0 };
const HOLE_DEPTH = 2.5;        /* deep enough to be a drop you can see, shallow enough to read as a channel rather than a pit */
const RAMP_RUN = 5;            /* the way out of the hole: a slope a player can walk up, so falling in costs time and not the run */

const LEDGE = { x0: 16, x1: 18, top: 0.8 };
const GAP1 = { x0: 10, x1: 12.4 };      /* 2.4 m: a walk-jump crosses it, standing still does not */
const GAP2 = { x0: 18, x1: 24.1 };      /* 6.1 m: beyond a run-jump from the ground, inside one from the ledge */
const PILLAR = { x: 21, top: 1.5 };     /* the last one: above a jump from the ground, below one from the ledge */

const width = (g) => +(g.x1 - g.x0).toFixed(2);
const gap1Width = () => width(GAP1);
const gap2Width = () => width(GAP2);

/* the five, in teaching order, with the lesson each one is placed to teach and the surface it sits on */
function collectibles() {
  return [
    { n: 1, x: 6, y: 1.2, on: 'ground', teaches: 'walk into it' },
    { n: 2, x: GAP1.x1 + 0.8, y: 1.2, on: 'ground', teaches: 'jump for distance' },
    { n: 3, x: (LEDGE.x0 + LEDGE.x1) / 2, y: LEDGE.top + 1.2, on: 'ledge', teaches: 'jump for height' },
    { n: 4, x: GAP2.x1 + 1.1, y: 1.2, on: 'ground', teaches: 'chain a jump from height' },
    { n: 5, x: PILLAR.x, y: PILLAR.top + 0.35, on: 'pillar', teaches: 'read the space, not the prompt' }
  ];
}

/* the holes, as negative geometry: a player who misses falls in and walks out up the ramp. Nothing here is a collider, which is
   the property the brief asks for - a hole teaches, a wall blocks. */
function holes() {
  return [
    { id: 'first', x0: GAP1.x0, x1: GAP1.x1, depth: HOLE_DEPTH, ramp: { from: GAP1.x0, run: RAMP_RUN } },
    { id: 'wide', x0: GAP2.x0, x1: GAP2.x1, depth: HOLE_DEPTH, ramp: { from: GAP2.x1, run: RAMP_RUN } }
  ];
}

/* can a player at `fromAlt` moving at `speed` cross a gap of `gapWidth`? The body needs its own radius of landing room, and the
   brief's teaching order depends on the answer: gap 1 yes from the ground, gap 2 no from the ground and yes from the ledge. */
const BODY = 0.35;
function crosses(gapWidth, speed, fromAlt) { return reach(speed, fromAlt) - BODY >= gapWidth; }

/* every collectible visible from the one before it, which is the brief's rule that keeps the chapter readable without text */
const SIGHT_MAX = 18;
function sight(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function chainVisible() {
  const c = collectibles();
  for (let i = 1; i < c.length; i++) if (sight(c[i - 1], c[i]) > SIGHT_MAX) return false;
  return true;
}

/* is the drop visible from the near edge? A hole is readable only if the player can see down into it before they jump, so the
   depth has to be more than a step and the far side has to be inside the camera's sight at the near edge. */
function dropVisible() {
  return HOLE_DEPTH >= 2 && width(GAP1) <= SIGHT_MAX && width(GAP2) <= SIGHT_MAX;
}


/* THE AREA, AS THE PIECES A MESH BUILDER AND A COLLISION TEST NEED.

   The strip runs along +x from 0 to AREA.length and is AREA.width wide in z, centred on z = 0. The two holes cross the strip
   from edge to edge, so the only way past them is over: that is what makes the gap a gap rather than a pit you can walk around.

   The ground is returned as the quads that are left when the holes are cut out of it. A builder that draws those quads has drawn
   a hole, not a texture of one - the drop is geometry the player falls into, which is the brief's "a hole with a drop you can see".
   Nothing here is a wall: there is no vertical blocker in the list, and a player who falls in walks out up a ramp that lies inside
   the hole's own footprint, along z, so it cannot make the strip wider or block the far edge. */
const HALF = AREA.width / 2;
function groundQuads() {
  const cuts = [0, GAP1.x0, GAP1.x1, GAP2.x0, GAP2.x1, AREA.length];
  const out = [];
  for (let i = 0; i < cuts.length; i += 2) {
    const x0 = cuts[i], x1 = cuts[i + 1];
    if (x1 > x0) out.push({ x0, x1, z0: -HALF, z1: HALF, y: AREA.ground });
  }
  return out;
}

/* one ramp per hole, rising along z from the floor to the ground at the hole's edge, so the slope is inside the footprint and a
   player who misses the jump is never trapped */
function ramps() {
  return holes().map(h => ({
    hole: h.id,
    x0: h.x0, x1: h.x1,
    zFrom: -HALF, zTo: -HALF + RAMP_RUN,
    yFrom: -h.depth, yTo: AREA.ground,
    riseOverRun: +(h.depth / RAMP_RUN).toFixed(2)
  }));
}

/* the two surfaces the chapter's height lessons stand on */
function platforms() {
  return [
    { id: 'ledge', x0: LEDGE.x0, x1: LEDGE.x1, z0: -3, z1: 3, top: LEDGE.top },
    { id: 'pillar', x0: PILLAR.x - 0.6, x1: PILLAR.x + 0.6, z0: -0.6, z1: 0.6, top: PILLAR.top }
  ];
}

/* the five as real placements: where the pickup sits, how close a player has to come, and what they are standing on */
function placements() {
  const COLLECT_RADIUS = 1.6;
  return collectibles().map(c => {
    const p = platforms().find(p => c.on === p.id);
    return { n: c.n, x: c.x, y: c.y, z: 0, on: c.on, radius: COLLECT_RADIUS, top: p ? p.top : AREA.ground, teaches: c.teaches };
  });
}

function buildChapterArea() {
  return {
    id: 'chapter', length: AREA.length, width: AREA.width, ground: groundQuads(),
    holes: holes(), ramps: ramps(), platforms: platforms(), pickups: placements(), walls: []
  };
}


/* THE FLOOR UNDER A POINT: what the player step needs to know to stand, fall and land in this area.

   The open world's ground is flat at y = 0 everywhere, so its player step has no need for this. The chapter is the first place
   where the surface under the player changes, and it changes three ways: a hole (below zero), a ramp inside the hole (a slope back
   up), and the two platforms (above zero). Returning null outside the strip keeps the answer honest: there is no chapter floor out
   there, and a caller that gets null must not treat it as ground level. */
function floorAt(x, z) {
  const px = Number(x), pz = Number(z);
  if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
  if (px < 0 || px > AREA.length || Math.abs(pz) > HALF) return null;
  /* the platforms are tested FIRST, because the pillar stands inside the wide hole: a point on the pillar is 1.5 m up, not the
     hole floor 4 m below it, and asking the hole first would put a player standing on the pillar inside the ground. */
  for (const p of platforms()) if (px >= p.x0 && px <= p.x1 && pz >= p.z0 && pz <= p.z1) return p.top;
  for (const h of holes()) {
    if (px >= h.x0 && px <= h.x1) {
      const r = ramps().find(q => q.hole === h.id);
      if (r && pz >= r.zFrom && pz <= r.zTo) {
        const t = (pz - r.zFrom) / (r.zTo - r.zFrom);
        return +(-h.depth + t * (AREA.ground + h.depth)).toFixed(4);
      }
      return -h.depth;
    }
  }
  return AREA.ground;
}

module.exports = {
  SPEED, SUBSTEP, AREA, HOLE_DEPTH, RAMP_RUN, LEDGE, GAP1, GAP2, PILLAR, BODY, SIGHT_MAX,
  airTimeFrom, peakFrom, reach, crosses, collectibles, holes, gap1Width, gap2Width, chainVisible, dropVisible, sight, floorAt, buildChapterArea, groundQuads, ramps, platforms, placements
};
