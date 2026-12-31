/* #357 the city generator needs to be askable for a bigger square, so a larger map can be measured by building one instead of
   scaling a finished one. This test fails on the shipped build: CITY_SIZE was a const with no setter. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');

test('the city size can be set, and only inside sane bounds', () => {
  assert.ok(/export let CITY_SIZE = 110/.test(src), 'CITY_SIZE must be mutable for the generator to be re-asked');
  assert.ok(/export function setCitySize\(n\)/.test(src), 'setCitySize must exist');
  const body = src.slice(src.indexOf('export function setCitySize'), src.indexOf('export function setCitySize') + 200);
  assert.ok(/n >= 40/.test(body) && /n <= 400/.test(body), 'the setter must clamp to a sane range');
});

test('buildCity reads the size at the top of a build, so a set before a load applies to that load', () => {
  assert.ok(/const S = CITY_SIZE;/.test(src), 'buildCity must read CITY_SIZE into S');
});

test('nothing in the play path calls the setter, so shipped behaviour cannot change', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  /* it is imported and handed to the debug surface so a probe can reach the bundle's own copy of the module, but it is never
     called from the game */
  assert.ok(app.includes("import { setCitySize } from '/cities.js'"), 'app.js should import it for the debug surface');
  /* #1583z the object literal gained a property before setCitySize, and this pinned the adjacency rather than the fact. It now
     asserts that the debug surface carries setCitySize at all, wherever it sits in the literal. */
  const surf = app.slice(app.indexOf('window.__lk = {'), app.indexOf('};', app.indexOf('window.__lk = {')));
  assert.ok(/\bsetCitySize\b/.test(surf), 'the probe reaches it through __lk');
  assert.ok(!app.includes('setCitySize('), 'app.js must never call setCitySize');
});
