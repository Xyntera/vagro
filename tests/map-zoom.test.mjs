import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapZoomFromStored, MAP_ZOOM_DEFAULT, MAP_ZOOM_MIN, MAP_ZOOM_MAX } from '../public/localmap.js';
import { PREF_NAMES, resetLocalSettings } from '../public/reset-prefs.js';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const map = readFileSync(new URL('../public/localmap.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('in-range map zoom is kept and bad values fall back to the default', () => {
  assert.equal(MAP_ZOOM_DEFAULT, 1);
  assert.equal(MAP_ZOOM_MIN, 1);
  assert.equal(MAP_ZOOM_MAX, 8);
  for (const raw of ['1', '2', '4', '8', ' 4 ', '1.5', 8]) assert.equal(mapZoomFromStored(raw), Number(String(raw).trim()), String(raw));
  for (const raw of [undefined, null, '', '   ', '0', '0.5', '9', '100', '-1', 'foo', 'NaN', 'Infinity', '1,5']) {
    assert.equal(mapZoomFromStored(raw), MAP_ZOOM_DEFAULT, String(raw));
  }
});

test('map zoom is one pref key, saved through the helpers and cleared by reset', () => {
  assert.match(app, /prefGet\('mapzoom',''\)/);
  assert.match(app, /prefSet\('mapzoom',v\)/);
  assert.equal(map.includes('localStorage'), false);
  assert.ok(PREF_NAMES.includes('mapzoom'));
  const mem = {
    bag: new Map([['vagro.pref.mapzoom', '4'], ['vagro.pref.quality', 'high'], ['lk.wallet', 'w']]),
    getItem(k) { return this.bag.has(k) ? this.bag.get(k) : null; },
    removeItem(k) { this.bag.delete(k); },
  };
  const removed = resetLocalSettings(mem);
  assert.ok(removed.includes('vagro.pref.mapzoom'));
  assert.equal(mem.getItem('vagro.pref.mapzoom'), null);
  assert.equal(mem.getItem('lk.wallet'), 'w');
});

test('map zoom readout stays in the panel stylesheet and does not reuse lk-badge', () => {
  const at = css.lastIndexOf('/* #60');
  assert.ok(at > css.length * 0.85, 'the map zoom override is at the end of style.css');
  const tail = css.slice(at);
  assert.match(tail, /#panel-localmap \.map-view-controls button \{ min-width: 44px; min-height: 44px; \}/);
  assert.equal(tail.includes('lk-badge'), false);
});
