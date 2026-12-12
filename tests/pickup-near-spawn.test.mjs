/* #291 every collectible must be a server slot, and the first slots must be the spots nearest the spawn so a new player
   has something within a few steps. These tests hold both rules where they can be checked without a running server. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { buildCitySlotsNear } = require('../pickup-slots.js');

test('the near spots fill the first slots, in order, with unique spots', () => {
  const near = [7, 3, 11];
  const arr = buildCitySlotsNear(6, 20, 1000, near, () => 0.5, () => 'flower');
  assert.equal(arr.length, 6);
  assert.deepEqual(arr.slice(0, 3).map(s => s.spot), near);
  assert.equal(new Set(arr.map(s => s.spot)).size, 6, 'no spot is used twice');
  arr.forEach((s, i) => assert.equal(s.id, i, 'id is the index'));
});

test('near indices outside the spot list are ignored, not trusted', () => {
  const arr = buildCitySlotsNear(4, 5, 0, [-1, 99, 2], () => 0.1, () => 'mango');
  assert.equal(arr.length, 4);
  assert.equal(arr[0].spot, 2);
  assert.equal(new Set(arr.map(s => s.spot)).size, 4);
  assert.ok(arr.every(s => s.spot >= 0 && s.spot < 5));
});

test('more near spots than slots still yields the requested count', () => {
  const arr = buildCitySlotsNear(2, 10, 0, [0, 1, 2, 3], () => 0.5, () => 'banana');
  assert.equal(arr.length, 2);
  assert.deepEqual(arr.map(s => s.spot), [0, 1]);
});

test('the client never creates an item without a server slot', () => {
  const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const spawn = src.slice(src.indexOf('function spawnPickup('), src.indexOf('function spawnPickup(') + 700);
  assert.match(spawn, /if \(slot === undefined \|\| slot === null\)/, 'spawnPickup refuses a missing slot');
  const seeds = (src.match(/seedPickups\(/g) || []).length;
  assert.equal(seeds, 1, 'seedPickups is only its own definition; nothing calls it any more');
  const near = (src.match(/seedNearSpawn\(/g) || []).length;
  assert.equal(near, 1, 'seedNearSpawn is only its own definition; nothing calls it any more');
});

test('the server has a spawn point for the hub and a default for every other city', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /const SPAWN_AT = \{ elysiumhub: \[0, -16\.6\], kerala: \[-20, -216\], default: \[0, 10\] \}/);
  assert.match(src, /nearestSpots\(city, NEAR_SPAWN\)/, 'slot construction asks for the nearest spots');
});
