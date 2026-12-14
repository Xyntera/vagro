/* The loader's rules, tested without a WebGL context: the slice is what loads first, a bad model costs itself and not the
   city, a failing background fetch is silent to the player, and tint clones the material instead of tinting every copy. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadRecords, loadRest, tintObject, fetchManifest, MANIFEST_URL } from '../public/assets/library-loader.js';
import { planLibrary, forCity } from '../public/assets/plan.js';

const manifest = JSON.parse(readFileSync(new URL('../public/assets/manifest.json', import.meta.url), 'utf8'));
const plan = forCity(planLibrary(manifest), 'lima');

/* a fake model loader: records the URLs it was asked for, and can be told to fail one */
const fake = (failIds = new Set()) => {
  const asked = [];
  const fn = async url => {
    asked.push(url);
    if ([...failIds].some(id => url.endsWith('/' + id.split('/').pop() + '.glb'))) throw new Error('404');
    return { name: '', userData: {}, traverse() {} };
  };
  fn.asked = asked;
  return fn;
};

/* every model is loaded by its full path from the manifest, so ../textures resolves against the model's own directory */
const load = fake();
const slice = await loadRecords(plan.slice, load);
assert.equal(slice.models.length, plan.slice.length, 'the whole slice loads');
for (const m of slice.models) assert.equal(load.asked.includes('/' + m.record.file), true, 'loaded by manifest path: ' + m.record.file);
assert.ok(load.asked.every(u => u.startsWith('/assets/')), 'every URL is under /assets/');
assert.ok(load.asked.every(u => !u.includes('..')), 'no relative traversal is rewritten into the URL');

/* one bad file costs itself, not the city */
const firstId = plan.slice[0].id;
const partial = await loadRecords(plan.slice, fake(new Set([firstId])));
assert.equal(partial.models.length, plan.slice.length - 1, 'a failed model is skipped');
assert.equal(partial.failed.length, 1, 'and recorded once');
assert.equal(partial.failed[0].id, firstId);

/* the background half never throws, and reports what it placed */
const placed = [];
const rest = await loadRest(plan, fake(), m => placed.push(m.record.id));
assert.equal(rest.loaded, plan.rest.length, 'the rest loads');
assert.equal(placed.length, plan.rest.length, 'and each one is handed to the city as it lands');
const broken = await loadRest(plan, async () => { throw new Error('offline'); }, () => { throw new Error('should not be called'); });
assert.equal(broken.loaded, 0, 'a dead background fetch loads nothing');
assert.equal(broken.failed.length, plan.rest.length, 'and records every model it could not get, without throwing');
assert.ok(broken.failed.every(f => f.why), 'each failure says why');

/* tint multiplies the material colour and clones it first, so one bench does not tint the city */
const fakeThree = { Color: class { constructor(hex) { this.hex = hex; this.mult = []; } multiply(c) { this.mult.push(c.hex); } } };
const mat = { color: { multiply() {} }, clone() { return { color: { multiply() {} }, userData: {} }; } };
const node = { material: mat, traverse(f) { f(this); } };
const n = tintObject(node, '#ff7a1a', fakeThree);
assert.equal(n, 1, 'one material tinted');
assert.notEqual(node.material, mat, 'the material was cloned, not shared');
assert.equal(node.material.userData.__tinted, true, 'and marked so a second pass does not tint it twice');
assert.equal(tintObject(node, '#ff7a1a', fakeThree), 0, 'a second pass is a no-op');

/* the manifest fetch is honest about failing */
await assert.rejects(() => fetchManifest(async () => ({ ok: false, status: 503 })), /manifest 503/);
assert.equal(MANIFEST_URL, '/assets/manifest.json');
