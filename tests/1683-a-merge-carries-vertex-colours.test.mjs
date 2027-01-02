/* #1683 A MERGE THAT DROPS A CHANNEL IS A SILENT DEFECT.

   mergeStatic copied position and normal into the merged buffer and nothing else, so merging a vertex-coloured group rendered it
   flat: the colours were in the geometry, the material asked for them, and the merged buffer had nowhere to put them. Nothing
   noticed, because the groups it had been pointed at until now had no colour channel at all. The live draw census found 17 such
   meshes at the identity transform - the group that looked most mergeable was the one where the merge would destroy data.

   These tests merge real geometry through the real function, loaded from source with its two import specifiers pointed at the
   repository's own files, so the assertions are about the merge rather than about the text of the merge. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const here = new URL('../public/', import.meta.url);
const mergeSrc = readFileSync(new URL('merge.js', here), 'utf8')
  .replace("'/vendor/three.module.js'", `'${new URL('vendor/three.module.js', here).href}'`)
  .replace("'./indexed-static.js'", `'${new URL('indexed-static.js', here).href}'`);
const mergeMod = await import('data:text/javascript;base64,' + Buffer.from(mergeSrc).toString('base64'));
const mergeStatic = mergeMod.mergeStatic;
const THREE = await import(new URL('vendor/three.module.js', here).href);

/* a coloured box: same material as its neighbour, its own colour in the geometry */
function colouredBox(colour, x, itemSize = 3) {
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * itemSize);
  for (let i = 0; i < n; i++) {
    arr[i * itemSize] = colour[0]; arr[i * itemSize + 1] = colour[1]; arr[i * itemSize + 2] = colour[2];
    if (itemSize === 4) arr[i * itemSize + 3] = 1;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, itemSize));
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }));
  mesh.position.x = x;
  return mesh;
}

test('both colours survive the merge, in one mesh', () => {
  const root = new THREE.Group();
  root.add(colouredBox([1, 0, 0], 0), colouredBox([0, 0, 1], 5));
  mergeStatic(root, [], undefined);
  const meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  assert.equal(meshes.length, 1, 'two coloured boxes become one mesh');
  const col = meshes[0].geometry.attributes.color;
  assert.ok(col, 'the merged geometry carries a colour attribute at all - before #1683 it carried none, and the group rendered flat');
  assert.equal(col.itemSize, 3, 'with the item size it was merged at');
  const seen = new Set();
  for (let i = 0; i < col.count; i++) seen.add([col.getX(i), col.getY(i), col.getZ(i)].map(v => v.toFixed(3)).join(','));
  assert.ok(seen.has('1.000,0.000,0.000'), 'the red box kept its colour');
  assert.ok(seen.has('0.000,0.000,1.000'), 'and so did the blue one, which is the half a position-only merge loses');
  assert.equal(meshes[0].material.vertexColors, true, 'the material still asks for vertex colours, so the buffer has to supply them');
});

test('a mesh that asks for vertex colours without carrying them is not merged, rather than merged white', () => {
  const root = new THREE.Group();
  const bare = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ vertexColors: true }));
  root.add(bare, colouredBox([0, 1, 0], 3));
  mergeStatic(root, [], undefined);
  const meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  assert.equal(meshes.length, 2, 'the bare one stays where it is and the coloured one is merged on its own');
  assert.ok(meshes.includes(bare), 'the unmergeable mesh is still in the tree - dropping it would be a worse defect than leaving it unmerged');
  const merged = meshes.find(m => m !== bare);
  assert.equal(merged.geometry.attributes.color.itemSize, 3);
});

test('a different colour item size is a different bucket, because a 4-component colour is not a 3-component one', () => {
  const root = new THREE.Group();
  root.add(colouredBox([1, 1, 0], 0, 3), colouredBox([0, 1, 1], 4, 4));
  mergeStatic(root, [], undefined);
  const meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  assert.equal(meshes.length, 2, 'two item sizes cannot share a merged buffer, so they stay apart');
  const sizes = meshes.map(m => m.geometry.attributes.color.itemSize).sort();
  assert.deepEqual(sizes, [3, 4], 'and each keeps its own size');
});

test('an uncoloured group still merges, and gains no colour attribute', () => {
  const root = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xff8800 });
  for (const x of [0, 4]) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); m.position.x = x; root.add(m); }
  mergeStatic(root, [], undefined);
  const meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  assert.equal(meshes.length, 1, 'the ordinary case still merges');
  assert.equal(meshes[0].geometry.attributes.color, undefined, 'and does not grow a channel nothing asked for');
});
