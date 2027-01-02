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

/* #1684 the in-view pass needs the camera and the three classes the module already imports, so a test that wants to exercise it
   has to hand them over rather than let the pass throw into its own catch and leave the numbers empty. Real three objects here:
   the city box is a real Box3 over a real group, and a bounding box is the thing under test. */
const THREE = await import(new URL('../public/vendor/three.module.js', import.meta.url).href);
function realCensus(nodes, world, camera) {
  const scene = new THREE.Scene();
  for (const n of nodes) scene.add(n);
  const body = bodyOf(app, 'function drawCensus()').replace(/^\{/, '').replace(/\}$/, '');
  const fn = new Function('scene', 'worldData', 'camera', 'Box3', 'Vector3', 'Frustum', 'Matrix4', body);
  const cam = camera || { updateMatrixWorld() {}, projectionMatrix: new THREE.Matrix4(), matrixWorldInverse: new THREE.Matrix4() };
  return fn(scene, { group: world || null }, cam, THREE.Box3, THREE.Vector3, THREE.Frustum, THREE.Matrix4);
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

/* #1682 A NAME IS NOT A DESCRIPTION.
   The white group in the live census split into a standard material outside the world and a basic transparent ribbon inside it,
   and the sample could not tell them apart: it carried the name, the nearest named ancestor, and two flags. Those cannot say
   whether a group is static geometry that may be merged, a parenting mistake that should be fixed instead, or a dynamic prop
   that must not be touched - so a group was being described from an impression. The sample now carries the geometry type, the
   material type and the three material flags that decide mergeability, the merge-blocking flags on the object, and the position. */
test('a sample describes the mesh, not just its name', () => {
  const solid = { ...mesh({ material: { type: 'MeshStandardMaterial', map: null, transparent: false, vertexColors: false, color: { getHexString: () => 'ffffff' } } }),
    geometry: { type: 'BoxGeometry' }, position: { x: 1.24, y: 2, z: -3.06 }, userData: { baked: 1 } };
  const s = censusOf([solid]).top[0].samples[0];
  assert.equal(s.geo, 'BoxGeometry', 'the geometry type is what says whether this is a wall or a ribbon');
  assert.equal(s.mat, 'MeshStandardMaterial');
  assert.equal(s.map, false, 'no texture');
  assert.equal(s.tr, false, 'not transparent');
  assert.equal(s.vc, false, 'no vertex colours');
  assert.equal(s.noMerge, true, 'and an object mergeStatic would refuse says so, rather than leaving the reader to guess why the count did not move');
  assert.deepEqual(s.pos, [1.2, 2, -3.1], 'the position is rounded to a decimetre, which is enough to find the thing and short enough to read');
});

test('the flags are read from the material, so a textured transparent ribbon reads differently from a wall', () => {
  const ribbon = { ...mesh({ material: { type: 'MeshBasicMaterial', map: { name: 'grain' }, transparent: true, vertexColors: true, color: { getHexString: () => 'ffffff' } } }),
    geometry: { type: 'PlaneGeometry' }, position: { x: 0, y: 0, z: 0 } };
  const s = censusOf([ribbon]).top[0].samples[0];
  assert.equal(s.geo, 'PlaneGeometry');
  assert.equal(s.mat, 'MeshBasicMaterial');
  assert.equal(s.map, true, 'a texture is the reason mergeStatic skips it, so the sample has to say so');
  assert.equal(s.tr, true);
  assert.equal(s.vc, true);
  assert.equal(s.noMerge, false);
});

test('a mesh with no geometry or material still yields a sample instead of throwing', () => {
  const bare = { ...mesh({ material: null }), position: { x: 0, y: 0, z: 0 } };
  const s = censusOf([bare]).top[0].samples[0];
  assert.equal(s.geo, '(none)');
  assert.equal(s.mat, '(none)');
  assert.equal(s.map, false);
});

/* #1684 ZERO IN VIEW FROM HERE IS NOT ZERO IN THE CITY.
   #e8fbff and birds both read 18 meshes and 0 in view from one camera, and that number alone cannot say whether they are behind
   that camera or outside the world altogether - the first is worth nothing to merge and the second is worth deleting. The census
   now tests each mesh against the world group's own bounding box: inside it, some camera in the city can see the thing. It is a
   proxy, not a line of sight, and the comment says so. */
test('a group is counted against the city, not only against this camera', () => {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const near = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  const far = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  far.position.set(1000, 0, 0);
  const world = new THREE.Group();
  world.add(near);
  const out = realCensus([world, far], world);
  const g = out.top.find(t => t.owner === 'mat:MeshBasicMaterial:#ffffff');
  assert.ok(g, 'both meshes share one owner');
  assert.equal(g.count, 2, 'the population is both of them');
  assert.equal(g.insideWorldBox, 1, 'only the one inside the world box counts as reachable from somewhere in this city');
  assert.ok(g.insideWorldBox < g.count, 'so a group can be large and still be out of the city entirely');
});

test('with no world group the city test does not silently zero a group', () => {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  const out = realCensus([a], null);
  const g = out.top.find(t => t.owner === 'mat:MeshBasicMaterial:#ffffff');
  assert.equal(g.insideWorldBox, 1, 'no box means no evidence against it, so it counts as in the city rather than disappearing');
});
