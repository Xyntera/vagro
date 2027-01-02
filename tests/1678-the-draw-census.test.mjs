/* #1678 WHO OWNS THE 256 DRAW CALLS.

   66k triangles and 256 draw calls is not a geometry problem: it is 258 triangles per call, and a phone pays driver overhead on
   every one. The overlay says how many, so the census has to say which, and the owner has to be something a fix can act on - a
   named object or the system that spawned it, a texture, a material - never "mesh".

   Run against a fake scene, because the arithmetic and the naming are the whole point and a real scene cannot be built here:
   named ancestors win, an unnamed mesh falls back to its texture then its material, hidden and unculled objects are counted
   separately, and instanced meshes are counted once each. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const mesh = (opts = {}) => ({ isMesh: true, visible: opts.visible !== false, frustumCulled: opts.culled !== false,
  layers: { mask: opts.mask === undefined ? 1 : opts.mask }, isInstancedMesh: !!opts.instanced,
  name: opts.name || '', parent: opts.parent || null, material: opts.material });

function censusOf(children, world) {
  const scene = { traverse: (fn) => { const walk = (o) => { fn(o); (o.children || []).forEach(walk); }; children.forEach(walk); } };
  /* worldData is the module variable the census reads to know whether a mesh lives under the world group */
  const fn = new Function('scene', 'worldData', bodyOf(app, 'function drawCensus()').replace(/^\{/, '').replace(/\}$/, ''));
  return fn(scene, world === undefined ? null : { group: world });
}

test('the owner is the named system, not the mesh', () => {
  const lamp = { name: 'streetlights', parent: null, children: [] };
  const out = censusOf([{ ...mesh({ parent: lamp }), children: [] }, { ...mesh({ parent: lamp }), children: [] }]);
  assert.equal(out.meshes, 2, 'both meshes are counted');
  assert.deepEqual(out.top.map(t => [t.owner, t.count]), [['streetlights', 2]], 'and both are attributed to the system that spawned them');
});

test('an unnamed mesh falls back to its texture, then to its material - never to "mesh"', () => {
  const out = censusOf([
    { ...mesh({ material: { type: 'MeshStandardMaterial', map: { name: 'citybits' }, color: { getHexString: () => 'ffffff' } } }) },
    { ...mesh({ material: { type: 'MeshBasicMaterial', map: null, color: { getHexString: () => 'ff8800' } } }) },
    { ...mesh({ material: null }) },
  ]);
  const owners = out.top.map(t => t.owner);
  assert.ok(owners.includes('tex:citybits'), 'a texture is an owner a fix can batch on');
  assert.ok(owners.includes('mat:MeshBasicMaterial:#ff8800'), 'and so is a material');
  assert.ok(owners.includes('unnamed'), 'and a mesh with nothing at all says so, rather than pretending');
  assert.ok(!owners.includes('mesh'), 'never the word mesh');
});

test('what should not be drawn is counted separately, because deleting it is cheaper than batching it', () => {
  const out = censusOf([
    { ...mesh({ visible: false }) },
    { ...mesh({ culled: false }) },
    { ...mesh({ instanced: true }) },
    { ...mesh({ mask: 4 }) },
    { ...mesh() },
  ]);
  assert.equal(out.hidden, 1, 'a hidden mesh is counted');
  assert.equal(out.noCull, 1, 'and one that is submitted even behind the camera');
  assert.equal(out.instanced, 1, 'an instanced mesh is one call, however many copies');
  assert.equal(out.offLayer, 1, 'and a mesh off the default layer is called out');
  assert.equal(out.meshes, 5, 'the population is the whole scene');
  assert.equal(out.distinctOwners, 1, 'and the groups are distinct owners');
});

test('the census exists only where the overlay does', () => {
  /* the whole line, not a window around it: the guard and the assignment are one statement and both matter */
  assert.ok(/if \(typeof window !== 'undefined' && perfEl\) window\.__drawCensus = drawCensus;/.test(app),
    'it is exposed only when the perf overlay is on, because it walks the whole scene');
});

/* #1679 A COUNT DOES NOT SAY WHETHER A GROUP CAN BE MERGED.
   A merged geometry loses its per-object transform and its own frustum test, so the next question per group is whether its
   meshes are static - and that has to be read, not assumed. Each group carries samples: the object's name, its nearest named
   ancestor, whether it came from the imported library, and whether it lives under the world group the builder merges. */
test('every group carries samples that say where its meshes came from', () => {
  const world = { name: 'world', parent: null, children: [] };
  const a = { ...mesh({ name: 'gem-1' }), parent: world, children: [], userData: { asset: { id: 'x' } } };
  const b = { ...mesh({ parent: world }), children: [] };
  world.children.push(a, b);
  const out = censusOf([world], world);
  /* a named mesh is its own owner; the unnamed one falls back - two groups, and the named one is the one to read */
  assert.equal(out.top.length, 2, 'the named mesh and the unnamed one are separate owners');
  const named = out.top.find(t => t.owner === 'gem-1');
  assert.ok(named, 'the named mesh owns its group');
  const s0 = named.samples[0];
  assert.equal(s0.name, 'gem-1', 'the object names itself');
  assert.equal(s0.parent, 'world', 'and its nearest named ancestor is recorded, which is the system that spawned it');
  assert.equal(s0.lib, true, 'an imported-library mesh says so');
  assert.equal(s0.world, true, 'and a mesh under the world group is marked, because that is the group the builder merges');
  /* an unnamed mesh takes its nearest named ancestor as its owner - that IS the system that spawned it - and its own name
     still reads '(unnamed)', so a group can show that some of its members never named themselves */
  const byWorld = out.top.find(t => t.owner === 'world');
  assert.ok(byWorld, 'the unnamed mesh is attributed to the group it lives in, not to the word mesh');
  assert.equal(byWorld.samples[0].name, '(unnamed)', 'and its own name says so rather than leaving a gap');
});

/* #1681 A MESH IN THE SCENE IS NOT A DRAW CALL.
   The first census counted 110 meshes under one material while the overlay said 270 draws, and the difference is the whole
   question a fix has to answer: an object behind the camera is not submitted. The census now asks the camera's frustum, per
   group, so the number to move is calls rather than objects - and it is labelled an estimate, because three culls with a bounding
   sphere and no shadow pass, and a census that overstates its own precision is the fault this day has been about. */
test('the census counts what is in view, per owner, and says it is an estimate', () => {
  const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const body = bodyOf(src, 'function drawCensus()');
  assert.ok(/Frustum/.test(body) && /intersectsObject/.test(body), 'the camera frustum decides what is in view');
  assert.ok(/inView/.test(body), 'and the count is reported per owner');
  assert.ok(/frustumCulled === false \? true/.test(body), 'an object with culling off is in view by construction, because it is submitted');
  assert.ok(/Frustum, Matrix4\}/.test(src), 'and the two three classes are imported, or the block throws on an undefined name');
});
