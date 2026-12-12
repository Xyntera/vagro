/* #293 the world cache: a stored city is an optimisation and never a source of truth.
   Rules this module enforces:
   - every entry is keyed by a build hash; no hash, no entry;
   - the store is capped by bytes and by city count, oldest evicted first;
   - anything missing, corrupt, or from another build version is a miss, and a miss is silent: the caller builds.
   The module is storage-only. It never decides what a city is; it stores what the builder produced and hands it back. */

export const BUILD_VERSION = 1; /* bump on ANY change that alters generated geometry, or stale cities come back */

/* a stable hash of everything that decides what a city looks like */
export function buildHash(cityId, extra = '') {
  const s = BUILD_VERSION + '|' + cityId + '|' + extra;
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = (h1 ^ c) >>> 0; h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (h2 + c * (i + 1)) >>> 0; h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/* payload shape, deliberately plain so it can be structured-cloned into IndexedDB and compared in tests:
   { hash, city, bytes, meshes: [{ mat: {color, emissive, emissiveIntensity, roughness, metalness, flatShading, side, type}, cast, recv, position: Float32Array, normal: Float32Array }], data: {...} } */

export function payloadBytes(payload) {
  let n = 0;
  for (const m of payload.meshes || []) n += (m.position ? m.position.byteLength : 0) + (m.normal ? m.normal.byteLength : 0);
  return n;
}

const DEFAULT_CAP = { maxBytes: 24 * 1024 * 1024, maxCities: 3 };

export function createWorldCache(adapter, cap = {}) {
  const limits = { ...DEFAULT_CAP, ...cap };
  const meta = async () => (await adapter.getMeta()) || { entries: {} };

  async function list() {
    const m = await meta();
    return Object.entries(m.entries).map(([hash, e]) => ({ hash, ...e })).sort((a, b) => a.used - b.used);
  }

  async function evict() {
    const m = await meta();
    const rows = Object.entries(m.entries).map(([hash, e]) => ({ hash, ...e })).sort((a, b) => a.used - b.used);
    let total = rows.reduce((s, r) => s + (r.bytes || 0), 0);
    let count = rows.length;
    for (const r of rows) {
      if (total <= limits.maxBytes && count <= limits.maxCities) break;
      await adapter.del(r.hash);
      delete m.entries[r.hash];
      total -= r.bytes || 0; count--;
    }
    await adapter.setMeta(m);
    return { total, count };
  }

  return {
    async get(city, hash) {
      try {
        const p = await adapter.get(hash);
        if (!p || p.hash !== hash || p.city !== city || !p.meshes) return null;
        const m = await meta(); if (!m.entries[hash]) return null;
        m.entries[hash].used = Date.now(); await adapter.setMeta(m);
        return p;
      } catch { return null; } /* a broken entry is a miss, never an error the player sees */
    },
    async put(city, hash, payload) {
      try {
        const bytes = payloadBytes(payload);
        const p = { ...payload, hash, city, bytes };
        await adapter.put(hash, p);
        const m = await meta();
        m.entries[hash] = { bytes, used: Date.now(), city };
        await adapter.setMeta(m);
        await evict();
        return { bytes };
      } catch { return null; } /* storage full or blocked: the game simply builds next time */
    },
    list, evict,
    async clear() { try { await adapter.clear(); await adapter.setMeta({ entries: {} }); } catch {} },
  };
}

/* a memory adapter, used by tests and as the fallback when IndexedDB is unavailable */
export function memoryAdapter() {
  const rows = new Map(); let m = { entries: {} };
  return {
    async get(k) { return rows.get(k) || null; },
    async put(k, v) { rows.set(k, v); },
    async del(k) { rows.delete(k); },
    async clear() { rows.clear(); },
    async getMeta() { return JSON.parse(JSON.stringify(m)); },
    async setMeta(v) { m = JSON.parse(JSON.stringify(v)); },
  };
}

/* IndexedDB adapter: one object store for payloads, one for the entry table */
export function idbAdapter(dbName = 'vagro-world-cache') {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds'); if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (store, mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(store, mode); const s = t.objectStore(store); const q = fn(s); t.oncomplete = () => res(q && 'result' in q ? q.result : undefined); t.onerror = () => rej(t.error); }); };
  return {
    get: (k) => tx('worlds', 'readonly', (s) => s.get(k)),
    put: (k, v) => tx('worlds', 'readwrite', (s) => s.put(v, k)),
    del: (k) => tx('worlds', 'readwrite', (s) => s.delete(k)),
    clear: () => tx('worlds', 'readwrite', (s) => s.clear()),
    getMeta: () => tx('meta', 'readonly', (s) => s.get('entries')).then((v) => v || { entries: {} }),
    setMeta: (v) => tx('meta', 'readwrite', (s) => s.put(v, 'entries')),
  };
}

/* #293 turn a built city into something storable: the merged meshes as raw buffers plus the plain-data half of the
   descriptor. Functions are deliberately dropped - they are rebuilt from this data by makeCityDescriptor, so a stored
   city can never carry a closure that disagrees with the data it came from. */
/* every field a rebuilt city needs and that is plain data. Anything generated during a build but not derivable from the
   city definition belongs here, or a cache hit would have to invent it. Functions are never stored; they are rebuilt. */
const PLAIN_FIELDS = ['places', 'colliders', 'itemSpots', 'occluders', 'roads', 'stage', 'plaza', 'airport', 'ferry', 'spawn', 'beachBalls', 'surf', 'pool', 'harbour', 'waterDepth', 'sky', 'fog', 'sun', 'parkRectGuard', 'sideStreets', 'clothingVenue', 'roadGate', 'mapRivers',
  'boatColliders', 'hasPool', 'boatData', 'shoreData', 'scalars'];

export function serializeDescriptor(desc) {
  if (!desc || !desc.group) return null;
  const meshes = [];
  desc.group.updateMatrixWorld(true);
  desc.group.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || !m.color) return;
    const pos = o.geometry.attributes.position.array;
    const nor = o.geometry.attributes.normal ? o.geometry.attributes.normal.array : new Float32Array(pos.length);
    meshes.push({
      mat: { color: m.color.getHex(), emissive: m.emissive ? m.emissive.getHex() : 0, emissiveIntensity: m.emissiveIntensity, roughness: m.roughness, metalness: m.metalness, flatShading: !!m.flatShading, side: m.side, type: m.type, transparent: !!m.transparent, opacity: m.opacity },
      cast: !!o.castShadow, recv: !!o.receiveShadow,
      position: Float32Array.from(pos), normal: Float32Array.from(nor),
    });
  });
  const data = {};
  for (const k of PLAIN_FIELDS) if (desc[k] !== undefined) data[k] = desc[k];
  /* the boat object carries methods, so only its data half is storable */
  if (desc.boat && typeof desc.boat === 'object') data.boatData = { ax: desc.boat.ax, line: desc.boat.line, sg: desc.boat.sg, colliders: desc.boat.colliders };
  if (desc.harbour && typeof desc.harbour === 'object') data.shoreData = { ax: desc.harbour.ax, line: desc.harbour.line, sg: desc.harbour.sg };
  /* the scalars the rebuilt functions close over: a hit must not have to guess any of them */
  data.scalars = {};
  for (const k of ['S', 'lim', 'SHORE_ON', 'ESH', 'SWIM_OUT', 'BALL_OUT', 'RING', 'shoreMax', 'stageH', 'circR1', 'rcuts']) if (desc[k] !== undefined) data.scalars[k] = desc[k];
  return { meshes, data };
}

/* rebuild just the geometry half: one Mesh per stored buffer. The caller supplies the three constructors, so this module
   stays free of a three import and can be tested without a renderer. */
export function rebuildGroup(stored, T) {
  const { BufferGeometry, BufferAttribute, Mesh, MeshStandardMaterial, MeshBasicMaterial, Color } = T;
  const group = new T.Group();
  for (const m of stored.meshes || []) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(m.position), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(m.normal), 3));
    g.computeBoundingSphere();
    const Mk = m.mat.type === 'MeshBasicMaterial' ? MeshBasicMaterial : MeshStandardMaterial;
    const mat = new Mk({ color: new Color(m.mat.color), emissive: new Color(m.mat.emissive || 0), emissiveIntensity: m.mat.emissiveIntensity, roughness: m.mat.roughness, metalness: m.mat.metalness, flatShading: !!m.mat.flatShading, side: m.mat.side, transparent: !!m.mat.transparent, opacity: m.mat.opacity });
    const mesh = new Mesh(g, mat); mesh.castShadow = m.cast; mesh.receiveShadow = m.recv; mesh.userData.baked = 1;
    group.add(mesh);
  }
  return group;
}

export function defaultAdapter() {
  try { if (typeof indexedDB !== 'undefined') return idbAdapter(); } catch {}
  return memoryAdapter();
}
