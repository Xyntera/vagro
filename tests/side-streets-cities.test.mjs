/* #352 side streets in every city that has room for them. The shipped set was Lima, Mexico City and Singapore, chosen by a
   probe that no longer exists in the repo. Measuring all 40 cities with the planner's own output showed eight more at 2 or
   more stubs, and a single orphan stub is not worth a city. This test fails on the shipped build. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const hooks = `
export async function resolve(spec, ctx, next) {
  if (spec === '/vendor/three.module.js') { const names = ["Vector3"];
    return { url: 'data:text/javascript,' + encodeURIComponent('export const ' + names.map(n => n + ' = class {}').join(', ') + ';'), shortCircuit: true }; }
  if (spec === '/world.js') return { url: 'data:text/javascript,export const put=()=>{},box=()=>{}', shortCircuit: true };
  return next(spec, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(hooks));
const { SIDE_STREET_CITIES, planSideStreets } = await import('../public/side-streets.js');

test('every city measured at 2 or more stubs has side streets', () => {
  for (const id of ['lima', 'mexicocity', 'singapore', 'berlin', 'stockholm', 'bangkok', 'lisbon', 'lagos', 'lagosisland', 'bogotadowntown', 'auckland'])
    assert.ok(SIDE_STREET_CITIES.has(id), id + ' has room for side streets and gets none');
});

test('a city measured at 0 or 1 stub stays out, so no city gets a single orphan street', () => {
  for (const id of ['delhi', 'paris', 'newyork', 'sydney', 'rio', 'capetown', 'istanbul', 'rome', 'moscow', 'athens', 'madrid',
    'jakarta', 'kualalumpur', 'elysiumhub', 'mumbai', 'dubai', 'london', 'tokyo', 'cairo', 'beijing', 'seoul', 'hongkong',
    'losangeles', 'buenosaires', 'toronto', 'amsterdam', 'marrakesh', 'nairobi', 'bogota'])
    assert.ok(!SIDE_STREET_CITIES.has(id), id + ' was measured at 0 or 1 stub');
});

test('the planner still yields at least 2 stubs on open ground, which is the bar the set is drawn at', () => {
  const stubs = planSideStreets({ ground: () => true, roadAsphalt: () => false, colliders: [], places: [], itemSpots: [], occ: new Set() });
  assert.ok(stubs.length >= 2, 'open ground yields ' + stubs.length);
});
