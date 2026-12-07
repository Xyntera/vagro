// #130 perf: the sun shadow pass renders every mesh with castShadow set —
// 300-770 of them per city — and most of the cost is tiny props whose shadows
// are invisible at play distance. Pure module: no DOM, no imports —
// unit-tested in tests/shadow-gate.test.mjs.

/* Meshes whose world bounding sphere is under this radius never pay the sun
   shadow pass. 0.4 m keeps bananas (~0.57 m), buildings, vehicles and the
   avatar body, while dropping jackfruit spikes, bolts, knobs and other
   sub-0.4 m decoration. */
export const SHADOW_MIN_RADIUS = 0.4;

/* Walk a THREE group/scene and clear castShadow on meshes below the
   threshold. Only ever removes casters, never adds them, so meshes the
   builder deliberately excluded stay excluded; any geometry that fails to
   measure keeps its shadow. Returns the number of meshes pruned. */
export function pruneSmallShadowCasters(root, minRadius) {
  const min = (typeof minRadius === 'number' && minRadius > 0) ? minRadius : SHADOW_MIN_RADIUS;
  if (!root || !root.traverse) return 0;
  let pruned = 0;
  root.traverse(o => {
    if (!o.isMesh || !o.castShadow) return;
    try {
      const g = o.geometry;
      if (g && !g.boundingSphere) g.computeBoundingSphere();
      if (!g || !g.boundingSphere) return;
      const s = o.scale || { x: 1, y: 1, z: 1 };
      const r = g.boundingSphere.radius * Math.max(s.x, s.y, s.z);
      if (r < min) { o.castShadow = false; pruned++; }
    } catch { /* keep the caster on any measurement failure */ }
  });
  return pruned;
}
