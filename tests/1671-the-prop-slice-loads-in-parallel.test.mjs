/* #1671 THE SLICE WAS LOADED ONE PROP AT A TIME AND IT COST SECONDS.

   Measured on a live load of the hub: twelve props, each file fetched in 9-22 ms, and 227-465 ms between one fetch starting and
   the next - 3,760 ms to mount a slice whose bytes total 136 KB. The gap is not the network and not the parse: it is the await
   coming back through a main thread already rendering the world behind the loader. Twelve in flight at once queue for the same
   frames instead of one per frame.

   What this pins is the property, not the milliseconds: more than one model in flight, never more than the bound, the slice's
   order kept, and a failure still costing only itself. A wall-clock assertion here would be a test that fails on a busy CI box
   for a reason that has nothing to do with the loader. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadRecords } from '../public/assets/library-loader.js';

const manifest = JSON.parse(readFileSync(new URL('../public/assets/manifest.json', import.meta.url), 'utf8'));
const records = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, file: 'assets/m' + i + '.glb', pack: 'p', categories: [], height_m: 1, triangles: 1 }));

/* a loader that records how many loads are open at once, and yields so the pool can overlap */
function tracking(opts = {}) {
  let open = 0, peak = 0;
  const asked = [];
  const fn = async (url) => {
    asked.push(url); open++; peak = Math.max(peak, open);
    await new Promise(r => setTimeout(r, 5));
    open--;
    if (opts.fail && url.endsWith(opts.fail)) throw new Error('404');
    return { name: '', userData: {}, traverse() {} };
  };
  fn.peak = () => peak;
  fn.asked = asked;
  return fn;
}

test('the slice loads several models at once, bounded, in order', async () => {
  const load = tracking();
  const out = await loadRecords(records, load);
  assert.equal(out.models.length, 12, 'the whole slice still loads');
  assert.equal(load.peak(), 4, 'four in flight - the default bound, not one and not all twelve');
  assert.deepEqual(out.models.map(m => m.record.id), records.map(r => r.id), 'the slice keeps its order, which the placements and the budget assume');
});

test('the bound is respected when a caller asks for more, and never collapses to one', async () => {
  const load = tracking();
  await loadRecords(records, load, { concurrency: 3 });
  assert.equal(load.peak(), 3, 'a caller can lower it');
  const load2 = tracking();
  await loadRecords(records, load2, { concurrency: 50 });
  assert.equal(load2.peak(), 8, 'and cannot raise it past the cap that keeps a phone out of a memory spike');
});

test('a failed model still costs itself and nothing else, with the pool', async () => {
  const load = tracking({ fail: '/assets/m5.glb' });
  const out = await loadRecords(records, load);
  assert.equal(out.models.length, 11, 'eleven load');
  assert.deepEqual(out.failed.map(f => f.id), ['m5'], 'and the failure is recorded once, by id');
  assert.equal(out.models[5].record.id, 'm6', 'the survivors keep their order with the hole in it');
});
