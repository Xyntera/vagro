/* Vagro - merge static meshes that share a material into few draw calls. Optional spatial cells keep frustum culling useful. */
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Vector3 } from '/vendor/three.module.js';
import { indexStatic } from './indexed-static.js';

function blocked(o) {
  for (let p = o; p; p = p.parent) if (p.userData && (p.userData.noMerge || p.userData.baked)) return true;
  return false;
}

/* #1685 THE CELL SIZE IS A TRADE, SO IT HAS TO BE MEASURABLE. The city merges with a 32-unit cell and the hub with 48, and nothing
   recorded why - so the only way to find out what the trade is worth was to edit the source and deploy twice. This reads an override
   from the query string instead: ?cell=64 merges at 64 without touching the default. It is clamped to a sane range and falls back on
   anything that is not a number, because a typo in a URL must not be able to leave the world unmerged or merge it into one draw. */
export function cellFromSearch(search, fallback) {
  try {
    const v = new URLSearchParams(search || '').get('cell');
    if (v === null) return fallback;
    const n = Number(v);
    return Number.isFinite(n) && n >= 8 && n <= 512 ? n : fallback;
  } catch (e) { return fallback; }
}

export function mergeStatic(root, skip, cell, indexed = false) {
  root.updateMatrixWorld(true);
  const inv = new Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map(), victims = [];
  const skipSet = new Set(); for (const g of skip) if (g) g.traverse(o => skipSet.add(o));
  root.traverse(o => {
    if (!o.isMesh || skipSet.has(o) || blocked(o) || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.material.map || o.material.transparent) return;
    const m = o.material;
    /* #1683 A MERGE THAT DROPS A CHANNEL IS A SILENT DEFECT. This function copied position and normal only, so merging a
       vertex-coloured group rendered it flat: the colours were in the geometry, the material asked for them, and the merged
       buffer had nowhere to put them. The live census found 17 such meshes sitting at the identity transform - the group that
       looked most mergeable was the one where the merge would destroy data. A mesh that asks for vertex colours without
       carrying them is not mergeable at all, and the colour channel and its item size are part of the bucket key, so a
       coloured mesh can never be merged into an uncoloured bucket. */
    const colSrc = m.vertexColors ? o.geometry.attributes.color : null;
    if (m.vertexColors && !colSrc) return;
    const wp = new Vector3().setFromMatrixPosition(o.matrixWorld); const cellKey = cell ? Math.floor(wp.x / cell) + ':' + Math.floor(wp.z / cell) : '';
    const key = [cellKey, m.type, m.color.getHex(), m.emissive ? m.emissive.getHex() : 0, m.emissiveIntensity, m.roughness, m.metalness, m.flatShading, m.side, o.castShadow, o.receiveShadow, colSrc ? 'vc' + colSrc.itemSize : 'vc0'].join('|');
    let b = buckets.get(key); if (!b) { b = { mat: m, cast: o.castShadow, recv: o.receiveShadow, pos: [], nor: [], col: [], colSize: colSrc ? colSrc.itemSize : 0 }; buckets.set(key, b); }
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(new Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!g.attributes.normal) g.computeVertexNormals();
    b.pos.push(g.attributes.position.array); b.nor.push(g.attributes.normal.array);
    if (b.colSize) b.col.push(g.attributes.color.array);
    victims.push(o); g.dispose();
  });
  for (const o of victims) {
    o.parent.remove(o);
    /* shared primitives (world.js geometry cache) stay alive for the next mesh and the next city */
    if (!(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
  }
  for (const b of buckets.values()) {
    const cat = arrs => { let n = 0; for (const a of arrs) n += a.length; const out = new Float32Array(n); let k = 0; for (const a of arrs) { out.set(a, k); k += a.length; } return out; };
    const geo = new BufferGeometry();
    const position = cat(b.pos), normal = cat(b.nor);
    const compact = indexed ? indexStatic(position, normal) : null;
    geo.setAttribute('position', new BufferAttribute(compact ? compact.position : position, 3));
    geo.setAttribute('normal', new BufferAttribute(compact ? compact.normal : normal, 3));
    if (b.colSize && b.col.length) geo.setAttribute('color', new BufferAttribute(cat(b.col), b.colSize));
    if (compact) geo.setIndex(new BufferAttribute(compact.index, 1));
    geo.computeBoundingSphere();
    const mesh = new Mesh(geo, b.mat); mesh.castShadow = b.cast; mesh.receiveShadow = b.recv; mesh.userData.baked = 1; root.add(mesh);
  }
}
