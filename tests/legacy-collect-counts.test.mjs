/* #243 the legacy collect path pays full value in the default mode and is documented as a known open exploit. The old
   counter said "old clients exist"; it never said which account or at what rate. This is the bounded per-player count,
   and it is measurement only: no rate limit, no rejection, no payout change. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createLegacyCounter, MAX_PLAYERS } = require('../legacy-collects.js');

test('each collect counts against the account that made it', () => {
  const c = createLegacyCounter();
  c.record('a'); c.record('a'); c.record('a'); c.record('b');
  const r = c.report();
  assert.equal(r.legacyCollects, 4);
  assert.equal(r.legacyPlayers24h, 2);
  assert.deepEqual(r.legacyTop, [3, 1]);
  assert.equal(r.legacyMaxPerPlayer, 3);
});

test('the structure is bounded and drops the oldest account first', () => {
  const c = createLegacyCounter({ maxPlayers: 2 });
  c.record('a'); c.record('b'); c.record('c');
  assert.equal(c.size, 2, 'never more than the cap');
  const r = c.report();
  assert.deepEqual(r.legacyTop, [1, 1]);
  assert.equal(r.legacyCollects, 3, 'the total keeps counting even after eviction');
});

test('the default cap is a fixed number, not the traffic', () => {
  assert.equal(typeof MAX_PLAYERS, 'number');
  assert.ok(MAX_PLAYERS > 0 && MAX_PLAYERS <= 100000, 'the cap must be a sane fixed number');
});

test('a quiet day forgets the accounts, so the report is about the last 24 hours', () => {
  const c = createLegacyCounter({ windowMs: 1000 });
  c.record('a', 0); c.record('b', 500);
  const r = c.report(5000);
  assert.equal(r.legacyPlayers24h, 0, 'both accounts are older than the window');
});

test('the report carries counts, never identifiers', () => {
  const c = createLegacyCounter();
  c.record('p_secret_player_id'); c.record('p_secret_player_id');
  const r = c.report();
  assert.deepEqual(Object.keys(r).sort(), ['legacyCollects', 'legacyMaxPerPlayer', 'legacyPlayers24h', 'legacyTop']);
  assert.equal(JSON.stringify(r).includes('p_secret'), false, 'the status endpoint is public: no ids in it');
});
