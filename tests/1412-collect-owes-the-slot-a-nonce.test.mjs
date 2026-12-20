/* #1412 the slot view carries the spot's coordinates, so a script could send them from anywhere and collect at the rate the
   route allows - 90 a minute. The nonce is issued per slot instance by /pickups and echoed by collect, so a collect costs the
   world's own cooldown (16-35 s). It does NOT prove the player was there; the comment says so, and this test pins only what the
   code does: the view issues a token, the route will not pay without it, and the client sends it back.

   Fails on the tree before it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the slot view was actually read', () => {
  const view = bodyOf(server, 'function slotView(');
  canary(view.length, 100, 'slotView body');
  assert.match(view, /sl\.nonce = crypto\.randomBytes\(8\)\.toString\('hex'\)/, 'the view no longer issues a per-slot token');
  assert.match(view, /nonce: sl\.nonce/, 'and does not hand it to the client');
});

test('the collect route will not pay without the slot it issued', () => {
  const route = bodyOf(server, "req.method === 'POST' && action === 'collect'");
  canary(route.length, 1500, 'collect route body');
  assert.match(route, /if \(!sl\.nonce \|\| String\(body\.nonce \|\| ''\) !== sl\.nonce\) return send\(res, 409/, 'the collect route no longer checks the slot token');
});

test('the client carries the token from the view to the collect', () => {
  assert.match(app, /function spawnPickup\(spot, forcedType, slot, nonce\)/, 'spawnPickup no longer takes the token');
  assert.match(app, /nonce: nonce \|\| null/, 'the pickup no longer keeps it');
  assert.match(app, /spawnPickup\(slotSpot\(sl\), t, sl\.id, sl\.nonce\)/, 'the sync no longer passes the view token');
  assert.match(app, /nonce: p\.nonce/, 'the collect body no longer echoes it');
  assert.match(app, /spawnPickup\(slotSpot\(nx\), t, nx\.id, nx\.nonce\)/, 'the next slot after a collect loses its token');
});

test('the next slot the server hands back carries its own token', () => {
  const route = bodyOf(server, "req.method === 'POST' && action === 'collect'");
  assert.match(route, /slotInfo = \{ next: slotView\(nxt, cityId0\), readyIn: delay \}/, 'the next slot is no longer built through slotView, so it would have no token');
});
