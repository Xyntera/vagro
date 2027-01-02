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
  /* #1666 the two functions that used to place items around the spawn on the client are DELETED, not merely uncalled: pickups are
     server-owned, and a client that could still place one would be a second owner of where an item is. */
  assert.ok(!/function seedPickups\(/.test(src), 'seedPickups is gone');
  assert.ok(!/function seedNearSpawn\(/.test(src), 'seedNearSpawn is gone');
  assert.equal((src.match(/seedPickups\(|seedNearSpawn\(/g) || []).length, 0, 'and nothing mentions them by call any more');
});

test('the server has a spawn point for the hub and a default for every other city', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /const SPAWN_AT = \{ elysiumhub: \[0, -16\.6\], kerala: \[-20, -216\], default: \[0, 10\] \}/);
  assert.match(src, /nearestSpots\(city, NEAR_SPAWN\)/, 'slot construction asks for the nearest spots');
});

test('the near slots are ahead of the spawn, inside the forward cone, not beside it', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /function inForwardCone/, 'the forward cone exists');
  /* #301 the cone is no longer a world-space guess at the view: it projects the real first frame, so the two properties this test
     was protecting moved with it - a spot behind the player is still refused, and a visible spot still wins before distance. Pin
     those where they now live rather than the literals that used to encode them. */
  assert.match(src, /return firstFrameIn\(sx, sz, sp\);/, 'the cone is the real first-frame projection');
  const cone = readFileSync(new URL('../pickup-cone.js', import.meta.url), 'utf8');
  assert.match(cone, /if \(!\(z <= spawn\[1\] - 1\)\) return false;/, 'a spot at or behind the player is not preferred');
  assert.match(cone, /Math\.abs\(frameNdc\(x, z, spawn\)\) <= MARGIN/, 'and the width of the frame decides the rest');
  assert.match(src, /inForwardCone\(p\[0\], p\[1\], sp\) \? d : d \+ 1e4/, 'cone spots win before distance decides');
});

test('the hub has spots ahead of the spawn so a new player has something to walk toward', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /out\.push\(\[0, -19\], \[-1\.8, -20\.4\], \[1\.8, -20\.4\]\)/, 'three plaza-path spots exist');
  const spawnZ = -16.6;
  for (const z of [-19, -20.4]) assert.ok(z < spawnZ - 2, 'each is in front of the player, not beside');
});
