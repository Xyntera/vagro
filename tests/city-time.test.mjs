import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITY_ZONES, zoneForCity, formatCityTime } from '../public/city-time.js';

const WORLD_CITIES = [
  'amsterdam', 'athens', 'auckland', 'bangkok', 'beijing', 'berlin', 'bogota', 'buenosaires', 'cairo', 'capetown',
  'delhi', 'dubai', 'hongkong', 'istanbul', 'jakarta', 'kualalumpur', 'lagos', 'lima', 'lisbon', 'london',
  'losangeles', 'madrid', 'marrakesh', 'mexicocity', 'moscow', 'mumbai', 'nairobi', 'newyork', 'paris', 'rio',
  'rome', 'seoul', 'singapore', 'stockholm', 'sydney', 'tokyo', 'toronto',
];

function offsetMinutes(zone, date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date);
  const get = type => parts.find(p => p.type === type).value;
  const wall = Date.UTC(+get('year'), +get('month') - 1, +get('day'), +get('hour'), +get('minute'), +get('second'));
  return Math.round((wall - date.getTime()) / 60000);
}

test('zone table covers the 37 world cities with real IANA names', () => {
  assert.deepEqual(Object.keys(CITY_ZONES).sort(), WORLD_CITIES);
  assert.equal(Object.keys(CITY_ZONES).length, 37);
  assert.throws(() => { CITY_ZONES.london = 'UTC'; }, TypeError);
  for (const id of WORLD_CITIES) {
    const zone = CITY_ZONES[id];
    assert.match(zone, /^[A-Za-z]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?$/);
    assert.equal(zoneForCity(id), zone);
    assert.equal(typeof new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(new Date(0)), 'string');
  }
});

test('five cities match a fixed reference, including India\'s half-hour offset', () => {
  const at = new Date('2026-01-15T12:00:00.000Z');
  assert.equal(formatCityTime('london', at), '12:00 PM');
  assert.equal(formatCityTime('newyork', at), '7:00 AM');
  assert.equal(formatCityTime('tokyo', at), '9:00 PM');
  assert.equal(formatCityTime('mumbai', at), '5:30 PM');
  assert.equal(formatCityTime('sydney', at), '11:00 PM');
  assert.equal(offsetMinutes('Asia/Kolkata', at), 5 * 60 + 30);
  assert.equal(offsetMinutes(zoneForCity('delhi'), at), 5 * 60 + 30);
  assert.equal(formatCityTime('delhi', at), formatCityTime('mumbai', at));
});

test('daylight saving moves London and Sydney; India does not', () => {
  const summer = new Date('2026-06-15T18:30:00.000Z');
  const winter = new Date('2026-12-15T18:30:00.000Z');
  assert.equal(formatCityTime('london', summer), '7:30 PM');
  assert.equal(formatCityTime('london', winter), '6:30 PM');
  assert.equal(formatCityTime('sydney', summer), '4:30 AM');
  assert.equal(formatCityTime('sydney', winter), '5:30 AM');
  assert.equal(formatCityTime('newyork', summer), '2:30 PM');
  assert.equal(formatCityTime('newyork', winter), '1:30 PM');
  assert.equal(formatCityTime('tokyo', summer), '3:30 AM');
  assert.equal(formatCityTime('tokyo', winter), '3:30 AM');
  assert.equal(formatCityTime('mumbai', summer), '12:00 AM');
  assert.equal(formatCityTime('mumbai', winter), '12:00 AM');
  assert.equal(offsetMinutes('Asia/Kolkata', summer), 330);
  assert.equal(offsetMinutes('Asia/Kolkata', winter), 330);
});

test('Kerala and the two districts share a listed zone; the Hub has none', () => {
  const at = new Date('2026-01-15T12:00:00.000Z');
  assert.equal(zoneForCity('kerala'), 'Asia/Kolkata');
  assert.equal(formatCityTime('kerala', at), '5:30 PM');
  assert.equal(zoneForCity('bogotadowntown'), zoneForCity('bogota'));
  assert.equal(formatCityTime('bogotadowntown', at), formatCityTime('bogota', at));
  assert.equal(zoneForCity('lagosisland'), zoneForCity('lagos'));
  assert.equal(formatCityTime('lagosisland', at), formatCityTime('lagos', at));
  assert.equal(zoneForCity('elysiumhub'), '');
  assert.equal(formatCityTime('elysiumhub', at), '');
  assert.equal(formatCityTime('nope', at), '');
  assert.equal(formatCityTime('london', new Date(NaN)), '');
  assert.equal(formatCityTime('london', 'not-a-date'), '');
});

test('every city formats as a plain clock time, and a narrow space becomes a normal space', () => {
  const at = new Date('2026-01-15T12:00:00.000Z');
  for (const id of WORLD_CITIES) {
    assert.match(formatCityTime(id, at), /^\d{1,2}:\d{2} (AM|PM)$/, id);
  }
  const narrow = formatCityTime('london', at).replace(' ', '\u202f');
  assert.equal(narrow.replace(/[\u202f\u00a0]/g, ' '), formatCityTime('london', at));
  assert.equal(formatCityTime('london', at).includes('\u202f'), false);
});

test('city-time.js is client only: no network and no stored data', () => {
  const src = readFileSync(new URL('../public/city-time.js', import.meta.url), 'utf8');
  for (const w of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB', 'navigator.geolocation', 'document.cookie']) {
    assert.equal(src.includes(w), false, w);
  }
  assert.match(src, /Intl\.DateTimeFormat/);
  assert.equal(src.includes('lk-badge'), false);
});
