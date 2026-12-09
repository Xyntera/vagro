// #155: every post-pass spot must actually place in its city — a missing
// photo spot, monument or clock tower fails npm run check. Loads every city
// in node (three.js runs in node; canvases are stubbed — text boards draw
// onto them but no pixels are ever read back, and nothing is rendered).
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

/* world.js / cities.js import browser URLs like '/vendor/three.module.js'.
   Map them to the real files in public/ for this test only (three.js runs
   in node, no browser needed). Runtime code is not changed. */
const pub = fileURLToPath(new URL('../public/', import.meta.url));
const hooks = `
import { pathToFileURL } from 'node:url';
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('/') && !spec.startsWith('//')) return { url: pathToFileURL(${JSON.stringify(pub)} + spec.slice(1)).href, shortCircuit: true };
  return next(spec, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(hooks));

/* Minimal canvas stub: city building draws text boards onto canvases.
   All 2d-context calls are no-ops; width/height are plain fields. */
const ctx2d = new Proxy({}, {
  get: (_t, p) => {
    if (p === 'measureText') return () => ({ width: 0 });
    if (p === 'createLinearGradient' || p === 'createRadialGradient') {
      return () => ({ addColorStop: () => {} });
    }
    return () => {};
  },
  set: () => true,
});
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d }),
};
/* cities.js reads window.__lkSkips directly (guarded only by truthiness). */
globalThis.window = globalThis;

const THREE = await import('/vendor/three.module.js');
const { buildCity, CITY_DEFS } = await import('../public/cities.js');

/* #65 obelisk cities get a monument instead of a clock tower; elysiumhub
   gets neither. Every other city gets a clock tower. (Same split as the
   #155 live check.) */
const OBELISK = ['lima', 'nairobi', 'jakarta', 'lagos', 'madrid', 'auckland', 'lisbon'];
const NO_TOWER = [...OBELISK, 'elysiumhub'];

const cities = Object.keys(CITY_DEFS);
const builtWorlds = new Map(); // build each city once: the post-pass tests share it (CPU-bound, the suite gate has a time limit)
const getWorld = (id) => { if (!builtWorlds.has(id)) builtWorlds.set(id, buildCity(new THREE.Scene(), id)); return builtWorlds.get(id); };
for (const id of cities) {
  test(`post-pass spots place in ${id}`, () => {
    const w = getWorld(id);
    const ud = w.group.userData;
    assert.ok(Array.isArray(ud.photoSpot) && ud.photoSpot.length === 2,
      `${id}: photoSpot missing (userData.photoSpot unset)`);
    if (OBELISK.includes(id)) {
      assert.ok(Array.isArray(ud.monument) && ud.monument.length === 2,
        `${id}: #65 obelisk missing (userData.monument unset)`);
    } else if (!NO_TOWER.includes(id)) {
      assert.ok(Array.isArray(ud.clockTower) && ud.clockTower.length === 2,
        `${id}: #7 clock tower missing (userData.clockTower unset)`);
    }
  });
}

// #7 plaza fountain: visual-only post-pass, placed in every city except the Hub (skipped only when no clear site exists).
test('plaza fountain places in every city', () => {
  const missing = [];
  for (const id of cities) {
    const w = getWorld(id);
    const f = w.group.userData.plazaFountain;
    if (id === 'elysiumhub') { assert.equal(f, undefined, 'hub has no fountain'); continue; }
    if (!(Array.isArray(f) && f.length === 2)) missing.push(id);
  }
  assert.deepEqual(missing, [], 'cities with no clear fountain site: ' + missing.join(','));
});

// #7 bandstand: visual-only post-pass, every city except the Hub.
test('bandstand places in every city', () => {
  const missing = [];
  for (const id of cities) {
    const w = getWorld(id);
    const f = w.group.userData.bandstand;
    if (id === 'elysiumhub') { assert.equal(f, undefined, 'hub has no bandstand'); continue; }
    if (!(Array.isArray(f) && f.length === 2)) missing.push(id);
  }
  assert.deepEqual(missing, [], 'cities with no clear bandstand site: ' + missing.join(','));
});

// #7 follow-up: the fountain and bandstand sit in or at the edge of the plaza (centre 0,-26), not 30+ m out. Report spread, require most cities within 26 m.
test('fountain and bandstand sit near the plaza in most cities', () => {
  const far = [];
  for (const id of cities) {
    if (id === 'elysiumhub') continue;
    const u = getWorld(id).group.userData;
    for (const k of ['plazaFountain', 'bandstand']) if (Array.isArray(u[k]) && Math.hypot(u[k][0], u[k][1] + 26) > 26) far.push(id + ':' + k + ':' + Math.round(Math.hypot(u[k][0], u[k][1] + 26)));
  }
  console.log('far from plaza:', far.length, far.join(' '));
  assert.ok(far.length <= 12, 'too many far placements: ' + far.join(' '));
});

// #7 stone arch: visual-only post-pass with a map stop, every city except the Hub.
test('stone arch places in every city with a map stop', () => {
  const missing = [];
  for (const id of cities) {
    const w = getWorld(id);
    const f = w.group.userData.stoneArch;
    if (id === 'elysiumhub') { assert.equal(f, undefined, 'hub has no arch'); continue; }
    if (!(Array.isArray(f) && f.length === 2) || !w.places.some(p => p.name === 'Stone arch')) missing.push(id);
  }
  assert.deepEqual(missing, [], 'cities with no clear arch site: ' + missing.join(','));
});

// #155 follow-up: every city with a photo spot also has a 'Group photo spot' map stop.
test('group photo spot has a map stop in every city', () => {
  const missing = [];
  for (const id of cities) {
    const w = getWorld(id);
    if (Array.isArray(w.group.userData.photoSpot) && !w.places.some(p => p.name === 'Group photo spot')) missing.push(id);
  }
  assert.deepEqual(missing, []);
});
