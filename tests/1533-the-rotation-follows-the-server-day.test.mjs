/* #1533 THE DAY'S ROTATION IS THE SERVER'S DAY, NOT THE DEVICE'S.

   Found by the fixture pass over the states no account can reach. The panel and the counts had already been moved onto the server's
   day (#1481, #1522), but the index that picks which goal the day is ABOUT - the HUD's pick and the panel's marked row - was still
   `Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000) % GOALS.length` in both places that compute it. On
   a device whose date disagrees with the server's, the marked row pointed at one goal while the counts, the streak and the panel's
   own "Counted on the server for ..." line described another. A day computed twice is two days.

   DRIVEN, NOT GREPPED: `dayIndexFrom` is pure, so the disagreement is produced here instead of asserted about a file. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dayIndexFrom } from '../public/server-day.js';

/* the formula that was in the client, kept here as the thing the new one must agree with whenever the two days agree */
const deviceIndex = (now, cycle) => Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000) % cycle;

test('with the device and the server on the same day, nothing about the rotation moves', () => {
  const days = [[2026, 11, 30], [2026, 0, 1], [2027, 0, 5], [2026, 5, 17], [2026, 11, 31]];
  for (const [y, m, d] of days) {
    for (const h of [0, 6, 12, 23]) {
      const device = new Date(y, m - 1, d, h, 30, 0);
      const iso = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      assert.equal(dayIndexFrom(iso, device, 5), deviceIndex(device, 5), 'the same day gives the same index: ' + iso + ' at ' + h);
    }
  }
});

test('the server day moves the rotation, not the device clock', () => {
  /* the device is still on the 30th, the server has turned over to the 31st: the marker must follow the counts */
  const device = new Date(2026, 11, 30, 23, 58, 0);
  const before = dayIndexFrom('2026-12-30', device, 5);
  const after = dayIndexFrom('2026-12-31', device, 5);
  assert.notEqual(before, after, 'the day changed, so the goal the day is about changed with it');
  assert.equal(after, deviceIndex(new Date(2026, 11, 31, 0, 30, 0), 5), 'and it is the 31st\'s index, which the device will not reach for another two minutes');
  /* the other direction: a device a day ahead cannot drag the rotation forward */
  assert.equal(dayIndexFrom('2026-12-30', new Date(2026, 11, 31, 0, 5, 0), 5), before);
});

test('before the server has answered, the device day is still the answer', () => {
  const device = new Date(2026, 11, 30, 9, 0, 0);
  assert.equal(dayIndexFrom(undefined, device, 5), deviceIndex(device, 5), 'the first frames have nothing better to go on');
  assert.equal(dayIndexFrom('', device, 5), deviceIndex(device, 5), 'an empty string is not an answer');
  assert.equal(dayIndexFrom('2026-1-5', device, 5), dayIndexFrom('2026-01-05', device, 5), 'an unpadded server day is normalised, as goalDayFrom does');
});

test('the index stays inside the cycle it is given', () => {
  for (let d = 1; d <= 28; d++) {
    const iso = '2026-02-' + String(d).padStart(2, '0');
    const i = dayIndexFrom(iso, null, 5);
    assert.ok(Number.isInteger(i) && i >= 0 && i < 5, 'a valid row index for ' + iso);
  }
  /* #1538 no default: a caller that forgets the cycle is told, rather than handed a rotation built for a set that no longer exists */
  assert.throws(() => dayIndexFrom('2026-12-30', null, 0), /needs the cycle length/, 'a missing cycle is an error, not a guess');
  assert.throws(() => dayIndexFrom('2026-12-30', null), /needs the cycle length/);
});

test('both places that pick the day\'s goal ask this one function', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.equal((app.match(/dayIndexFrom\(state\._todayDay, null, GOALS\.length\)/g) || []).length, 2, 'the HUD pick and the panel marker');
  assert.ok(!/getTimezoneOffset\(\) \* 60000\) \/ 86400000\) % GOALS\.length/.test(app), 'and no site still builds the index from the device clock');
});
