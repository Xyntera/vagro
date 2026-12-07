import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

/* world.js imports browser URLs like '/vendor/three.module.js'. Map them to the real files in public/ for this test only
   (three.js runs in node, no browser needed). Runtime code is not changed. */
const pub = fileURLToPath(new URL('../public/', import.meta.url));
const hooks = `
import { pathToFileURL } from 'node:url';
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('/') && !spec.startsWith('//')) return { url: pathToFileURL(${JSON.stringify(pub)} + spec.slice(1)).href, shortCircuit: true };
  return next(spec, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(hooks));
const W = await import('../public/world.js');
const { WORLD, DISTRICTS, SHORE_PTS, districtZone, shoreXAt, shoreAngleAt, ghatsXAt, districtAt, INLAND_RECT, WEST_OWNER, GHATS_DX } = W;

test('WORLD: south edge is north plus all district zones', () => {
  assert.equal(DISTRICTS.length, 14);
  assert.equal(WORLD.south, WORLD.north + DISTRICTS.length * WORLD.zoneH);
  assert.equal(WORLD.south, 448);
});

test('districtZone: zones tile the map with no gaps and a centre in the middle', () => {
  for (let i = 0; i < DISTRICTS.length; i++) {
    const z = districtZone(i);
    assert.equal(z.z1 - z.z0, WORLD.zoneH);
    assert.equal(z.zc, (z.z0 + z.z1) / 2);
    if (i) assert.equal(z.z0, districtZone(i - 1).z1);
  }
  assert.equal(districtZone(0).z0, WORLD.north);
  assert.equal(districtZone(DISTRICTS.length - 1).z1, WORLD.south);
});

test('shoreXAt: hits the waypoints, clamps outside, interpolates between', () => {
  for (const [z, x] of SHORE_PTS) assert.ok(Math.abs(shoreXAt(z) - x) < 1e-9, 'waypoint z=' + z);
  assert.equal(shoreXAt(-9999), SHORE_PTS[0][1]);
  assert.equal(shoreXAt(9999), SHORE_PTS.at(-1)[1]);
  const [[za, xa], [zb, xb]] = [SHORE_PTS[1], SHORE_PTS[2]];
  assert.ok(Math.abs(shoreXAt((za + zb) / 2) - (xa + xb) / 2) < 1e-9);
});

test('SHORE_PTS: z strictly increasing and the coast drifts east going south', () => {
  for (let i = 1; i < SHORE_PTS.length; i++) {
    assert.ok(SHORE_PTS[i][0] > SHORE_PTS[i - 1][0]);
    assert.ok(SHORE_PTS[i][1] > SHORE_PTS[i - 1][1]);
  }
});

test('shoreAngleAt: matches the local segment and is a small eastward angle', () => {
  const [[z0, x0], [z1, x1]] = [SHORE_PTS[0], SHORE_PTS[1]];
  assert.ok(Math.abs(shoreAngleAt((z0 + z1) / 2) - Math.atan2(x1 - x0, z1 - z0)) < 1e-12);
  for (let z = -440; z <= 440; z += 40) { const a = shoreAngleAt(z); assert.ok(a > 0 && a < 0.2, 'z=' + z + ' a=' + a); }
  const n = SHORE_PTS.length;
  const last = Math.atan2(SHORE_PTS[n - 1][1] - SHORE_PTS[n - 2][1], SHORE_PTS[n - 1][0] - SHORE_PTS[n - 2][0]);
  assert.equal(shoreAngleAt(9999), last);
});

test('ghatsXAt: drifts east by GHATS_DX across the map height', () => {
  const span = WORLD.south - WORLD.north;
  assert.ok(Math.abs((ghatsXAt(span) - ghatsXAt(0)) - GHATS_DX) < 1e-9);
  assert.ok(ghatsXAt(300) > ghatsXAt(-300));
});

test('districtAt: out of bounds is -1, coastal bands map to their own index', () => {
  assert.equal(districtAt(0, WORLD.north - 1), -1);
  assert.equal(districtAt(0, WORLD.south + 1), -1);
  for (const i of [0, 1, 3, 4, 6, 7, 9, 10, 12, 13]) { // bands with no inland split
    const zc = districtZone(i).zc;
    assert.equal(districtAt(WORLD.shoreX - 20, zc), i, 'west of the split, band ' + i);
  }
});

test('districtAt: inland bands split west strip between coastal neighbours, east side is the inland district', () => {
  for (const i of [2, 5, 8, 11]) {
    const z = districtZone(i), [n, s] = WEST_OWNER[i];
    const gx = ghatsXAt(z.zc);
    assert.equal(districtAt(gx - 5, z.z0 + 1), n, 'north half of band ' + i);
    assert.equal(districtAt(gx - 5, z.z1 - 1), s, 'south half of band ' + i);
    const r = INLAND_RECT[i];
    assert.equal(districtAt(gx + 5, (r[0] + r[1]) / 2), i, 'east of the split, band ' + i);
  }
});

test('M, box, put: material defaults, overrides and placement', () => {
  const m = W.M('#ff8800');
  assert.equal(m.flatShading, true);
  assert.equal(m.roughness, 0.9);
  assert.equal(m.metalness, 0);
  assert.equal(m.color.getHexString(), 'ff8800');
  assert.equal(W.M('#fff', { roughness: 0.2 }).roughness, 0.2);
  const b = W.box(2, 3, 4, '#123456');
  assert.deepEqual([b.geometry.parameters.width, b.geometry.parameters.height, b.geometry.parameters.depth], [2, 3, 4]);
  const parent = { children: [], add(o) { this.children.push(o); } };
  const out = W.put(parent, b, 1, 2, 3, 0.5);
  assert.equal(out, b);
  assert.deepEqual([b.position.x, b.position.y, b.position.z], [1, 2, 3]);
  assert.equal(b.rotation.y, 0.5);
  assert.equal(b.castShadow, true);
  assert.equal(b.receiveShadow, true);
  assert.equal(parent.children.length, 1);
});
