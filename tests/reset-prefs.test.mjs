import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RESET_KEYS, PREF_NAMES, resetLocalSettings } from '../public/reset-prefs.js';

const mem = init => { const m = new Map(Object.entries(init)); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), keys: () => [...m.keys()].sort() }; };

test('clears the UI preference keys and leaves everything else alone', () => {
  const s = mem({ 'vagro.pref.quality': 'saver', 'vagro.pref.muted': '1', 'vagro.pref.hints': '0', lk_freeze_sound: '1', 'vagro.pref.recent': '["rio"]', 'lk.wallet': 'w', 'lk.lastCity': 'rio', 'vagro.goals': 'g', 'vagroClaimed': '1', 'lk.friends': 'f', 'other.site': 'x' });
  const removed = resetLocalSettings(s);
  assert.deepEqual(removed.sort(), ['lk_freeze_sound', 'vagro.pref.hints', 'vagro.pref.muted', 'vagro.pref.quality']);
  assert.deepEqual(s.keys(), ['lk.friends', 'lk.lastCity', 'lk.wallet', 'other.site', 'vagro.goals', 'vagro.pref.recent', 'vagroClaimed']);
});

test('is safe on empty or blocked storage', () => {
  assert.deepEqual(resetLocalSettings(mem({})), []);
  const blocked = { getItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  assert.deepEqual(resetLocalSettings(blocked), []);
});

test('key list matches the preferences app.js reads and writes', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const used = new Set([...app.matchAll(/pref(?:Get|Set)\('([a-z0-9_-]+)'/g)].map(m => m[1]));
  for (const n of used) assert.ok(PREF_NAMES.includes(n), 'app.js uses pref "' + n + '" but reset does not clear it');
  for (const n of PREF_NAMES) assert.ok(used.has(n), 'reset clears "' + n + '" but app.js never uses it');
  assert.ok(!RESET_KEYS.some(k => /account|points|token|login|wallet|recent/i.test(k)));
});

test('reset-prefs.js has no network calls', () => {
  const src = readFileSync(new URL('../public/reset-prefs.js', import.meta.url), 'utf8');
  for (const w of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket']) assert.equal(src.includes(w), false, w);
});
