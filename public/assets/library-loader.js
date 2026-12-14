/* Loading the imported library into a city.
   Two rules decide everything here.

   The slice is the only thing on the critical path: buildings, street furniture and one vehicle arrive before the player can
   play, and the rest is fetched once they are walking. The background fetch must degrade honestly - if it fails the player
   keeps a complete-looking city from the slice and never sees an error about art, because nothing about the art is missing
   that they would notice.

   And the model files are not self-contained: 25 of the 46 reference a shared texture at ../textures/<pack>__<name>.png
   relative to the glb, which is what makes a pack's colour map download once instead of fifteen times. GLTFLoader resolves
   that against the model's own URL, so the loader must load each model by its full path and must not rewrite it.

   Scale is baked into the vertices and every record's transform is identity: nothing here applies transform.scale, because
   applying it again makes the bench seven centimetres long. Tint multiplies the material colour, and there are no vertex
   colours anywhere in this library, so a tint step that expected COLOR_0 would silently do nothing. */

export const MANIFEST_URL = '/assets/manifest.json';

export async function fetchManifest(fetchImpl = fetch) {
  const r = await fetchImpl(MANIFEST_URL);
  if (!r || !r.ok) throw new Error('manifest ' + ((r && r.status) || 'unreachable'));
  return r.json();
}

/* Load a set of records. `loadModel(url)` returns a three.js Object3D; it is injected so this file can be tested without a
   WebGL context. A model that fails is recorded and skipped: one bad file must not cost the city. */
export async function loadRecords(records, loadModel) {
  const models = [], failed = [];
  for (const rec of records) {
    try {
      const object = await loadModel('/' + rec.file);
      if (!object) { failed.push({ id: rec.id, why: 'empty' }); continue; }
      object.name = rec.id;
      object.userData.asset = { id: rec.id, pack: rec.pack, categories: rec.categories || [], height_m: rec.height_m, triangles: rec.triangles };
      models.push({ record: rec, object });
    } catch (e) {
      failed.push({ id: rec.id, why: String((e && e.message) || e).slice(0, 120) });
    }
  }
  return { models, failed };
}

/* the background half: never throws, never reports to the player, and calls back as each model lands so a city can place it
   without waiting for the set */
export async function loadRest(plan, loadModel, onModel) {
  const out = { loaded: 0, failed: [] };
  for (const rec of plan.rest) {
    try {
      const object = await loadModel('/' + rec.file);
      if (!object) { out.failed.push({ id: rec.id, why: 'empty' }); continue; }
      object.name = rec.id;
      object.userData.asset = { id: rec.id, pack: rec.pack, categories: rec.categories || [], height_m: rec.height_m, triangles: rec.triangles };
      out.loaded++;
      if (onModel) { try { onModel({ record: rec, object }); } catch (e) { out.failed.push({ id: rec.id, why: 'place: ' + String((e && e.message) || e).slice(0, 80) }); } }
    } catch (e) {
      out.failed.push({ id: rec.id, why: String((e && e.message) || e).slice(0, 120) });
    }
  }
  return out;
}

/* Per-city tint multiplies whatever colour the material already carries - texture or material colour, both packs in this
   library use one or the other. Materials are shared between clones of the same model, so this clones the material before
   touching it; tinting one bench must not tint every bench in the city. */
export function tintObject(object, colour, three) {
  if (!object || !colour) return 0;
  const c = new three.Color(colour);
  let touched = 0;
  object.traverse(node => {
    const mats = node.material ? (Array.isArray(node.material) ? node.material : [node.material]) : [];
    for (const m of mats) {
      if (!m || !m.color || m.userData && m.userData.__tinted) continue;
      if (!m.userData) m.userData = {};
      if (!m.__tintClone) { const clone = m.clone(); clone.__tintClone = true; node.material = Array.isArray(node.material) ? node.material.map(x => (x === m ? clone : x)) : clone; }
      const target = Array.isArray(node.material) ? node.material.find(x => x.__tintClone) : node.material;
      target.color.multiply(c);
      target.userData.__tinted = true;
      touched++;
    }
  });
  return touched;
}
