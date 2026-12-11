import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

/* side-streets.js imports browser URLs ('/vendor/three.module.js', '/world.js'). Map them to empty stubs
   for this test only. The planner is pure and never touches them. Runtime code is not changed. */
const hooks = `
export async function resolve(spec, ctx, next) {
  if (spec === '/vendor/three.module.js') { /* #300 named imports need the stub to export the names the module actually uses */
    const names = ["Vector3"];
    const src = 'export const ' + names.map(n => n + ' = class {}').join(', ') + ';';
    return { url: 'data:text/javascript,' + encodeURIComponent(src), shortCircuit: true }; }
  if (spec === '/world.js') return { url: 'data:text/javascript,export const put=()=>{},box=()=>{}', shortCircuit: true };
  return next(spec, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(hooks));
const { planSideStreets } = await import('../public/side-streets.js');

const LEN = 14;
const open = (over = {}) => ({
  ground: () => true,
  roadAsphalt: () => false,
  colliders: [], places: [], itemSpots: [], occ: new Set(),
  ...over,
});
/* a stub as a rectangle: runs along ax, LEN long, 3.2 wide */
const rect = s => s.ax === 'x'
  ? { x0: s.x - LEN / 2, x1: s.x + LEN / 2, z0: s.z - 1.6, z1: s.z + 1.6 }
  : { x0: s.x - 1.6, x1: s.x + 1.6, z0: s.z - LEN / 2, z1: s.z + LEN / 2 };
const inside = (r, x, z, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
const hits = (stubs, x, z, m) => stubs.filter(s => inside(rect(s), x, z, m));

test('open ground gives stubs, each LEN long, none in the spawn plaza', () => {
  const stubs = planSideStreets(open());
  assert.ok(stubs.length > 0);
  for (const s of stubs) {
    assert.equal(s.len, LEN);
    assert.ok(s.ax === 'x' || s.ax === 'z');
    assert.ok(Math.hypot(s.x, s.z + 26) > 24 - 1, 'stub centre must stay out of the plaza');
  }
});

test('the same input gives the same stubs (deterministic)', () => {
  assert.deepEqual(planSideStreets(open()), planSideStreets(open()));
});

test('a collider on a stub removes it', () => {
  const base = planSideStreets(open());
  const target = base[0];
  const after = planSideStreets(open({ colliders: [{ x: target.x, z: target.z, r: 1 }] }));
  assert.ok(!after.some(s => s.x === target.x && s.z === target.z));
  assert.equal(hits(after, target.x, target.z, 0).length, 0);
});

test('a rectangular collider (hw/hd) removes it too', () => {
  const target = planSideStreets(open())[0];
  const after = planSideStreets(open({ colliders: [{ x: target.x, z: target.z, hw: 1, hd: 1 }] }));
  assert.ok(!after.some(s => s.x === target.x && s.z === target.z));
});

test('water blocks stubs: nothing is placed where ground() is false', () => {
  const ground = (x, z) => z < 0; /* sea for z >= 0 */
  const stubs = planSideStreets(open({ ground }));
  assert.ok(stubs.length > 0);
  for (const s of stubs) assert.ok(rect(s).z1 < 0, 'stub reaches into water: ' + JSON.stringify(s));
  assert.equal(planSideStreets(open({ ground: () => false })).length, 0);
});

test('a place blocks a stub near it', () => {
  const target = planSideStreets(open())[0];
  const after = planSideStreets(open({ places: [{ name: 'x', x: target.x, z: target.z, r: 20 }] }));
  assert.ok(!after.some(s => s.x === target.x && s.z === target.z));
});

test('a pickup spot on a stub removes it', () => {
  const target = planSideStreets(open())[0];
  const after = planSideStreets(open({ itemSpots: [{ x: target.x, z: target.z }] }));
  assert.ok(!after.some(s => s.x === target.x && s.z === target.z));
});

test('something standing there (occupancy cell) removes the stub', () => {
  const target = planSideStreets(open())[0];
  const occ = new Set([Math.round(target.x / 1.5) + ',' + Math.round(target.z / 1.5)]);
  const after = planSideStreets(open({ occ }));
  assert.ok(!after.some(s => s.x === target.x && s.z === target.z));
});

test('a stub never crosses another road', () => {
  const band = (x, z, p) => Math.abs(z + 60) < 3 + p; /* east-west road at z=-60 */
  const base = planSideStreets(open());
  assert.ok(base.some(s => s.ax === 'x' && Math.abs(s.z + 60) < 7), 'test needs a stub near the band');
  const stubs = planSideStreets(open({ roadAsphalt: band }));
  for (const s of stubs.filter(s => s.ax === 'x')) assert.ok(Math.abs(s.z + 60) >= 4.5, 'stub overlaps the road: ' + JSON.stringify(s));
  assert.ok(stubs.length < base.length);
});

test('stubs keep apart from each other', () => {
  const stubs = planSideStreets(open());
  for (let i = 0; i < stubs.length; i++) for (let j = i + 1; j < stubs.length; j++) {
    assert.ok(Math.hypot(stubs[i].x - stubs[j].x, stubs[i].z - stubs[j].z) >= LEN, `stubs ${i} and ${j} too close`);
  }
});

test('the planner does not change its input', () => {
  const ctx = open({ colliders: [{ x: 50, z: 50, r: 3 }], places: [{ x: 0, z: 0, r: 5 }], itemSpots: [{ x: 9, z: 9 }] });
  const copy = JSON.stringify([ctx.colliders, ctx.places, ctx.itemSpots]);
  planSideStreets(ctx);
  assert.equal(JSON.stringify([ctx.colliders, ctx.places, ctx.itemSpots]), copy);
});
