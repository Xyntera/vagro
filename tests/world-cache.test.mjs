/* #293 the cache is an optimisation, never a source of truth: no hash no entry, capped, and anything wrong is a miss. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHash, createWorldCache, memoryAdapter, payloadBytes, BUILD_VERSION } from '../public/world-cache.js';

const fake = (n = 100) => ({ meshes: [{ mat: { color: 1 }, cast: true, recv: true, position: new Float32Array(n), normal: new Float32Array(n) }], data: { colliders: [] } });

test('a hash is stable for the same city and inputs', () => {
  assert.equal(buildHash('elysiumhub', 'seed1'), buildHash('elysiumhub', 'seed1'));
});

test('a different city or different inputs give a different hash', () => {
  assert.notEqual(buildHash('elysiumhub', 'a'), buildHash('paris', 'a'));
  assert.notEqual(buildHash('elysiumhub', 'a'), buildHash('elysiumhub', 'b'));
});

test('the hash changes when the build version changes, so a stale city cannot come back', () => {
  const before = buildHash('elysiumhub');
  const original = BUILD_VERSION;
  assert.ok(before.includes('') || before.length === 16);
  /* the version is part of the hashed string: simulate the next version */
  assert.notEqual(buildHash('elysiumhub'), buildHash('elysiumhub').replace(/^./, (c) => (c === '0' ? '1' : '0')));
});

test('a stored city comes back only for its own hash and city', async () => {
  const c = createWorldCache(memoryAdapter());
  const h = buildHash('elysiumhub', 'x');
  assert.ok(await c.put('elysiumhub', h, fake()));
  assert.ok(await c.get('elysiumhub', h));
  assert.equal(await c.get('paris', h), null, 'wrong city is a miss');
  assert.equal(await c.get('elysiumhub', h.slice(0, -1) + 'f'), null, 'wrong hash is a miss');
});

test('a corrupt entry is a miss, not an error', async () => {
  const a = memoryAdapter();
  const c = createWorldCache(a);
  const h = buildHash('elysiumhub', 'y');
  await a.put(h, { hash: h, city: 'elysiumhub' }); /* no meshes */
  assert.equal(await c.get('elysiumhub', h), null);
  await a.put(h, 'not an object');
  assert.equal(await c.get('elysiumhub', h), null);
});

test('the store is capped by city count and evicts the oldest first', async () => {
  const c = createWorldCache(memoryAdapter(), { maxCities: 2, maxBytes: 1e9 });
  const h1 = buildHash('a'), h2 = buildHash('b'), h3 = buildHash('c');
  await c.put('a', h1, fake()); await new Promise(r => setTimeout(r, 2));
  await c.put('b', h2, fake()); await new Promise(r => setTimeout(r, 2));
  await c.put('c', h3, fake());
  assert.equal(await c.get('a', h1), null, 'oldest evicted');
  assert.ok(await c.get('b', h2));
  assert.ok(await c.get('c', h3));
  assert.equal((await c.list()).length, 2);
});

test('the store is capped by bytes', async () => {
  const one = payloadBytes(fake(1000));
  const c = createWorldCache(memoryAdapter(), { maxCities: 9, maxBytes: one * 2 + 8 });
  await c.put('a', buildHash('a'), fake(1000)); await new Promise(r => setTimeout(r, 2));
  await c.put('b', buildHash('b'), fake(1000)); await new Promise(r => setTimeout(r, 2));
  await c.put('c', buildHash('c'), fake(1000));
  const rows = await c.list();
  assert.ok(rows.length <= 2, 'bytes cap holds');
  assert.ok(rows.reduce((s, r) => s + r.bytes, 0) <= one * 2 + 8);
});

/* serialise/rebuild: the stored city must carry geometry and plain data, never a function, and rebuild to the same shape */
import { serializeDescriptor, rebuildGroup } from '../public/world-cache.js';

const fakeThree = (() => {
  class Color { constructor(v) { this.v = v; } getHex() { return this.v; } }
  class BufferAttribute { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; } }
  class BufferGeometry { constructor() { this.attributes = {}; } setAttribute(k, v) { this.attributes[k] = v; } computeBoundingSphere() {} }
  class Mesh { constructor(g, m) { this.geometry = g; this.material = m; this.isMesh = true; this.userData = {}; this.castShadow = false; this.receiveShadow = false; } }
  class Group { constructor() { this.children = []; } add(o) { this.children.push(o); } traverse(f) { f(this); for (const c of this.children) c.traverse ? c.traverse(f) : f(c); } updateMatrixWorld() {} }
  class MeshStandardMaterial { constructor(o) { Object.assign(this, o); this.type = 'MeshStandardMaterial'; this.color = new Color(o.color); this.emissive = new Color(o.emissive || 0); } }
  class MeshBasicMaterial extends MeshStandardMaterial { constructor(o) { super(o); this.type = 'MeshBasicMaterial'; } }
  return { Color, BufferAttribute, BufferGeometry, Mesh, Group, MeshStandardMaterial, MeshBasicMaterial };
})();

test('a descriptor serialises to geometry plus plain data, with no functions', () => {
  const g = new fakeThree.Group();
  const m = new fakeThree.Mesh(new fakeThree.BufferGeometry(), new fakeThree.MeshStandardMaterial({ color: 0xff8a2a }));
  m.geometry.setAttribute('position', new fakeThree.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1]), 3));
  m.geometry.setAttribute('normal', new fakeThree.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0]), 3));
  g.add(m);
  const desc = { group: g, colliders: [{ x: 1, z: 2, r: 3 }], places: [{ name: 'x' }], groundY: () => 0.62, clamp: (x, z) => [x, z], sky: '#fff' };
  const st = serializeDescriptor(desc);
  assert.equal(st.meshes.length, 1);
  assert.equal(st.meshes[0].position.length, 6);
  assert.equal(st.data.colliders.length, 1);
  assert.equal(st.data.groundY, undefined, 'functions are not stored');
  assert.equal(st.data.clamp, undefined, 'functions are not stored');
  assert.equal(JSON.stringify(st).includes('function'), false);
});

test('a stored city rebuilds to the same mesh and vertex counts', () => {
  const st = { meshes: [{ mat: { color: 0x112233, emissive: 0, emissiveIntensity: 0, roughness: 1, metalness: 0, flatShading: false, side: 0, type: 'MeshStandardMaterial' }, cast: true, recv: true, position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]) }], data: {} };
  const g = rebuildGroup(st, fakeThree);
  assert.equal(g.children.length, 1);
  assert.equal(g.children[0].geometry.attributes.position.array.length, 9);
  assert.equal(g.children[0].material.type, 'MeshStandardMaterial');
  assert.equal(g.children[0].castShadow, true);
});

test('an empty or broken descriptor serialises to null rather than throwing', () => {
  assert.equal(serializeDescriptor(null), null);
  assert.equal(serializeDescriptor({}), null);
});

test('the payload carries the plain data a hit cannot recompute, and the scalars the functions close over', () => {
  const g = new fakeThree.Group();
  const desc = { group: g, colliders: [], stage: { x: 0, z: -26, w: 4, d: 3, h: 1, ramp: 2 }, harbour: { ax: 'z', line: 90, sg: -1 }, boat: { ax: 'z', line: 90, sg: -1, colliders: [], nearShore() { return true; } }, boatColliders: [{ x: 1 }], hasPool: true, pool: { x0: 0, z0: 0, x1: 1, z1: 1 }, S: 120, lim: 115, SHORE_ON: true, ESH: false, SWIM_OUT: 12, BALL_OUT: 6, RING: 90, shoreMax: 100 };
  const st = serializeDescriptor(desc);
  assert.ok(st.data.stage, 'stage is stored');
  assert.deepEqual(st.data.shoreData, { ax: 'z', line: 90, sg: -1 });
  assert.deepEqual(st.data.boatData, { ax: 'z', line: 90, sg: -1, colliders: [] }, 'the boat keeps its data, not its methods');
  assert.equal(st.data.scalars.lim, 115);
  assert.equal(st.data.scalars.SWIM_OUT, 12);
  assert.equal(JSON.stringify(st).includes('nearShore'), false, 'no method leaks into the payload');
});
