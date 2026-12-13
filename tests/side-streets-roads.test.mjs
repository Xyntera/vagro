/* #355 the fourteen cities that got no side streets. The four-fixed-road planner returns nothing in a city whose roads are
   sides or a cluster, which is why Paris, New York and twelve more had none. The road-network planner asks the city where
   its roads are. This test fails on the shipped build: the function did not exist. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const hooks = `
export async function resolve(spec, ctx, next) {
  if (spec === '/vendor/three.module.js') return { url: 'data:text/javascript,export const Vector3 = class {};', shortCircuit: true };
  if (spec === '/world.js') return { url: 'data:text/javascript,export const put=()=>{},box=()=>{}', shortCircuit: true };
  return next(spec, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(hooks));
const { planSideStreets, planSideStreetsFromRoads, SIDE_STREET_CITIES, SIDE_STREET_ROAD_CITIES } = await import('../public/side-streets.js');

const LEN = 14, HW = 1.6;
const open = (over = {}) => ({ ground: () => true, roadAsphalt: () => false, colliders: [], places: [], itemSpots: [], occ: new Set(), ...over });

/* a road along x=60, which none of the four fixed roads (x=0, z=0, z=40, x=-40) covers */
const side = (x, z, m = 0) => Math.abs(x - 60) < 2 + m;

test('a city whose only road is a side gets side streets beside that side', () => {
  const ctx = open({ roadAsphalt: side });
  const stubs = planSideStreetsFromRoads(ctx);
  assert.ok(stubs.length >= 2, 'expected side streets beside the side, got ' + stubs.length);
});

test('where the four fixed roads are blocked, the fixed planner finds nothing and the road planner still does', () => {
  /* a row of colliders walling off x=0, z=0, z=40 and x=-40 over the whole playable square: the fixed planner has nowhere
     left, which is the situation Paris and New York are in for their own reasons (sides, rivers, a tight cluster). */
  const walls = [];
  for (let t = -90; t <= 90; t += 6) {
    walls.push({ x: 0, z: t, r: 5 }, { x: t, z: 0, r: 5 }, { x: t, z: 40, r: 5 }, { x: -40, z: t, r: 5 });
  }
  const ctx = open({ roadAsphalt: side, colliders: walls });
  assert.equal(planSideStreets(ctx).length, 0, 'the four-fixed-road planner should have nowhere to go');
  assert.ok(planSideStreetsFromRoads(ctx).length >= 2, 'the road planner should still find room beside the side');
});

test('every stub sits beside the road and never on it', () => {
  const ctx = open({ roadAsphalt: side });
  for (const s of planSideStreetsFromRoads(ctx)) {
    const hx = s.ax === 'x' ? LEN / 2 : HW, hz = s.ax === 'x' ? HW : LEN / 2;
    for (let dx = -hx; dx <= hx; dx += 1) for (let dz = -hz; dz <= hz; dz += 1) {
      assert.ok(!side(s.x + dx, s.z + dz, 0), 'stub overlaps the road at ' + JSON.stringify(s));
    }
    /* and the road edge is within reach of it */
    let near = false;
    for (let d = -(LEN + 8); d <= LEN + 8 && !near; d += 1)
      if (side(s.x + (s.ax === 'x' ? d : 0), s.z + (s.ax === 'x' ? 0 : d), 0)) near = true;
    assert.ok(near, 'stub is nowhere near the road: ' + JSON.stringify(s));
  }
});

test('a city with no roads at all gets none, so the planner cannot invent streets in open ground', () => {
  assert.equal(planSideStreetsFromRoads(open()).length, 0);
});

test('the cap holds, and stubs keep apart', () => {
  const stubs = planSideStreetsFromRoads(open({ roadAsphalt: side }), 3);
  assert.ok(stubs.length <= 3, 'cap ignored: ' + stubs.length);
  for (let i = 0; i < stubs.length; i++) for (let j = i + 1; j < stubs.length; j++)
    assert.ok(Math.hypot(stubs[i].x - stubs[j].x, stubs[i].z - stubs[j].z) >= LEN, 'stubs too close');
});

test('the fourteen cities with none are the ones routed to the road planner', () => {
  for (const id of ['delhi', 'paris', 'newyork', 'sydney', 'rio', 'capetown', 'istanbul', 'rome', 'moscow', 'athens', 'madrid', 'jakarta', 'kualalumpur', 'elysiumhub'])
    assert.ok(SIDE_STREET_ROAD_CITIES.has(id), id + ' should use the road-network planner');
  for (const id of SIDE_STREET_ROAD_CITIES) assert.ok(!SIDE_STREET_CITIES.has(id), id + ' is in both sets');
});

test('the planner does not change its input', () => {
  const ctx = open({ roadAsphalt: side, colliders: [{ x: 50, z: 50, r: 3 }] });
  const copy = JSON.stringify(ctx.colliders);
  planSideStreetsFromRoads(ctx);
  assert.equal(JSON.stringify(ctx.colliders), copy);
});
