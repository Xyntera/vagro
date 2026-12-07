import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { footerText, footerHeight, footerLayout, POSTCARD_BRAND } from '../public/postcard.js';

test('footer text is the city name and Vagro, nothing else', () => {
  assert.deepEqual(footerText('Lisbon'), { left: 'Lisbon', right: 'VAGRO' });
  assert.deepEqual(footerText('  Kerala '), { left: 'Kerala', right: 'VAGRO' });
  assert.equal(footerText('').left, 'Vagro');
  assert.equal(footerText(null).left, 'Vagro');
  assert.equal(POSTCARD_BRAND, 'VAGRO');
});

test('footer layout adds a strip below the picture and scales with width', () => {
  assert.equal(footerHeight(100), 56);
  assert.equal(footerHeight(1000), 110);
  const L = footerLayout(780, 1688);
  assert.equal(L.top, 1688);
  assert.equal(L.total, 1688 + L.strip);
  assert.ok(L.baseline > L.top && L.baseline < L.total);
  assert.ok(L.rule >= 2 && L.font > 0 && L.pad > 0);
});

test('postcard.js is client only: no network, storage or player data', () => {
  const src = readFileSync(new URL('../public/postcard.js', import.meta.url), 'utf8');
  for (const w of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB', 'playerName', 'account']) assert.equal(src.includes(w), false, w);
});

test('app.js postcard path builds the name from the city only', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("makePostcard(raw, placeName(state.city))"));
});
