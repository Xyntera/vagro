/* Little World - scenery-only side streets (issue #2, option b). Original code, no external assets.
   Post-pass: runs after the city is generated, draws no random numbers, adds no colliders and moves
   nothing that already exists. A street is kept only where the ground is clear, otherwise skipped. */
import { Vector3 } from '/vendor/three.module.js';
import { put, box } from '/world.js';

/* Only the cities that have free ground for it. #352 measured all 40 cities with a rig that records the planner's own
   output on each city load (/tmp/rec/streets4.js): the four fixed main roads leave room for 4 stubs in Singapore, 3 in Lima,
   Mexico City, Berlin and Stockholm, 2 in Bangkok, Lisbon, Lagos, Lagos Island, Bogota Downtown and Auckland, and 0 or 1
   everywhere else. A single orphan stub is not worth a city, so the set is every city at 2 or more. Raising the count in the
   rest needs stubs placed off the city's own road network rather than the four fixed roads - a different change. */
export const SIDE_STREET_CITIES = new Set(['lima', 'mexicocity', 'singapore', 'berlin', 'stockholm',
  'bangkok', 'lisbon', 'lagos', 'lagosisland', 'bogotadowntown', 'auckland']);

const LEN = 14, HW = 1.6, STEP = 8, CELL = 1.5;
/* the four straight main roads: the coordinate that stays fixed along the road (x=0, z=0, z=40, x=-40), its value, half width */
const MAINS = [{ fix: 'x', c: 0, hw: 4.5 }, { fix: 'z', c: 0, hw: 4.5 }, { fix: 'z', c: 40, hw: 3 }, { fix: 'x', c: -40, hw: 3 }];

/* grid of cells that already hold something standing above the ground (merged or not) */
function occupancy(world) {
  const occ = new Set(), v = new Vector3();
  world.updateMatrixWorld(true);
  world.traverse(o => {
    const pos = o.isMesh && o.geometry && o.geometry.attributes.position;
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (v.y > 1) occ.add(Math.round(v.x / CELL) + ',' + Math.round(v.z / CELL));
    }
  });
  return occ;
}

/* pure planner: returns [{x, z, ax, len}] stubs (ax = direction the stub runs along) */
export function planSideStreets(ctx) {
  const { ground, roadAsphalt, colliders, places, itemSpots, occ } = ctx;
  const hit = (x, z) => {
    if (!ground(x, z)) return true;
    if (Math.hypot(x, z + 26) < 24) return true; /* the spawn plaza */
    for (const c of colliders) {
      if (c.hw !== undefined ? Math.abs(x - c.x) < c.hw + 2.5 && Math.abs(z - c.z) < c.hd + 2.5 : Math.hypot(x - c.x, z - c.z) < (c.r || 0) + 2.5) return true;
    }
    for (const p of places) if (Math.hypot(x - p.x, z - p.z) < (p.r || 0) * .5 + 2) return true;
    for (const s of itemSpots) if (Math.hypot(x - s.x, z - s.z) < 3) return true;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (occ.has((Math.round(x / CELL) + dx) + ',' + (Math.round(z / CELL) + dz))) return true;
    return false;
  };
  const out = [];
  for (const m of MAINS) {
    for (let t = -90; t <= 90; t += STEP) {
      for (const sg of [-1, 1]) {
        /* the stub starts at the road edge and runs away from it */
        const e0 = m.hw, e1 = m.hw + LEN;
        let ok = true;
        for (let d = e0; d <= e1 && ok; d += CELL) for (let w = -HW - 1; w <= HW + 1 && ok; w += CELL) {
          /* t runs along the road, w across the stub, d out from the road centre */
          const off = m.c + sg * d, x = m.fix === 'x' ? off : t + w, z = m.fix === 'x' ? t + w : off;
          if (hit(x, z)) ok = false;
          else if (d > e0 + 2 && roadAsphalt(x, z, 1.5)) ok = false; /* never cross another road */
        }
        /* keep stubs apart from each other */
        const cx = m.fix === 'x' ? m.c + sg * (m.hw + LEN / 2) : t, cz = m.fix === 'x' ? t : m.c + sg * (m.hw + LEN / 2);
        if (ok && !out.some(o => Math.hypot(o.x - cx, o.z - cz) < LEN)) out.push({ x: cx, z: cz, ax: m.fix === 'x' ? 'x' : 'z', len: LEN });
      }
    }
  }
  return out;
}

/* #355 the other fourteen cities. The planner above only knows four fixed roads, which is why Paris, New York, Sydney, Rome
   and ten more got nothing: their roads are diagonals, rivers or a tight cluster and none of them lie along x=0, z=0, z=40 or
   x=-40. This planner asks the city where its own roads are, through the same roadAsphalt predicate the driving code uses, and
   puts a stub beside any road edge with room for it. Deterministic: fixed grid, fixed order, no random numbers, no colliders,
   nothing moved that already exists. */
export const SIDE_STREET_ROAD_CITIES = new Set(['delhi', 'paris', 'newyork', 'sydney', 'rio', 'capetown', 'istanbul', 'rome',
  'moscow', 'athens', 'madrid', 'jakarta', 'kualalumpur', 'elysiumhub']);

export function planSideStreetsFromRoads(ctx, maxStubs = 10) {
  const { ground, roadAsphalt, colliders, places, itemSpots, occ } = ctx;
  const hit = (x, z) => {
    if (!ground(x, z)) return true;
    if (Math.hypot(x, z + 26) < 24) return true; /* the spawn plaza */
    for (const c of colliders) {
      if (c.hw !== undefined ? Math.abs(x - c.x) < c.hw + 2.5 && Math.abs(z - c.z) < c.hd + 2.5 : Math.hypot(x - c.x, z - c.z) < (c.r || 0) + 2.5) return true;
    }
    for (const p of places) if (Math.hypot(x - p.x, z - p.z) < (p.r || 0) * .5 + 2) return true;
    for (const s of itemSpots) if (Math.hypot(x - s.x, z - s.z) < 3) return true;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (occ.has((Math.round(x / CELL) + dx) + ',' + (Math.round(z / CELL) + dz))) return true;
    return false;
  };
  const isRoad = (x, z) => roadAsphalt(x, z, .5);
  const R = 88, STEP = 2, out = [];
  const clear = (cx, cz, ax) => {
    /* the whole footprint, plus a margin, must be clear and off every road */
    const hx = ax === 'x' ? LEN / 2 : HW, hz = ax === 'x' ? HW : LEN / 2;
    for (let dx = -hx; dx <= hx; dx += CELL) for (let dz = -hz; dz <= hz; dz += CELL) {
      const x = cx + dx, z = cz + dz;
      if (hit(x, z)) return false;
      if (roadAsphalt(x, z, 1.2)) return false; /* never touch another road */
    }
    return true;
  };
  for (let z = -R; z <= R && out.length < maxStubs; z += STEP) {
    for (let x = -R; x <= R && out.length < maxStubs; x += STEP) {
      if (isRoad(x, z)) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (out.length >= maxStubs) break;
        const rx = x + dx * STEP, rz = z + dz * STEP;
        if (!isRoad(rx, rz)) continue; /* only where a road edge is next door */
        /* the road must run ACROSS the neighbour direction, or a stub built square to it would graze the road:
           for a road to the +x/-x side the road has to run along z, and the stub then runs along x. */
        const alongZ = isRoad(rx, rz + 6) && isRoad(rx, rz - 6);
        const alongX = isRoad(rx + 6, rz) && isRoad(rx - 6, rz);
        const ax = dx ? 'x' : 'z';
        if (dx ? !alongZ : !alongX) continue; /* a diagonal or a corner: leave it alone */
        if (dx && (alongX && !alongZ)) continue;
        if (dz && (alongZ && !alongX)) continue;
        const cx = x - dx * (LEN / 2 + .6), cz = z - dz * (LEN / 2 + .6); /* away from the road, not across it */
        if (!clear(cx, cz, ax)) continue;
        if (out.some(o => Math.hypot(o.x - cx, o.z - cz) < LEN)) continue; /* keep stubs apart */
        out.push({ x: cx, z: cz, ax, len: LEN });
      }
    }
  }
  return out;
}

export function buildSideStreets(world, id, ctx) {
  const fromRoads = SIDE_STREET_ROAD_CITIES.has(id);
  if (!SIDE_STREET_CITIES.has(id) && !fromRoads) return 0;
  const stubs = fromRoads ? planSideStreetsFromRoads({ ...ctx, occ: occupancy(world) }) : planSideStreets({ ...ctx, occ: occupancy(world) });
  for (const s of stubs) {
    const w = s.ax === 'x' ? s.len : HW * 2, d = s.ax === 'x' ? HW * 2 : s.len;
    put(world, box(w, .08, d, '#33353c'), s.x, .646, s.z).castShadow = false;
    /* thin orange centre line, dashed */
    for (let k = -s.len / 2 + 1.5; k < s.len / 2 - .5; k += 2.2) {
      const lw = s.ax === 'x' ? 1.1 : .16, ld = s.ax === 'x' ? .16 : 1.1;
      put(world, box(lw, .02, ld, '#ff8a2a', { emissive: '#ff8a2a', emissiveIntensity: .35 }), s.ax === 'x' ? s.x + k : s.x, .695, s.ax === 'x' ? s.z : s.z + k).castShadow = false;
    }
  }
  return stubs.length;
}
