// #179 Help copy follows the primary pointer. Keyboard lines stay on a fine pointer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { helpUsesTouch } from '../public/help-controls.js';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const src = fs.readFileSync(new URL('../public/help-controls.js', import.meta.url), 'utf8');

function media(coarse, fine) {
  return (q) => ({ matches: q.includes('coarse') ? coarse : q.includes('fine') ? fine : false });
}

test('coarse pointer is touch, a fine pointer stays on keys, touch points are the fallback', () => {
  assert.equal(helpUsesTouch(media(true, false), 0), true);
  assert.equal(helpUsesTouch(media(true, false), 5), true);
  assert.equal(helpUsesTouch(media(false, true), 10), false, 'a touchscreen laptop keeps keyboard Help');
  assert.equal(helpUsesTouch(media(false, true), 0), false);
  assert.equal(helpUsesTouch(media(false, false), 2), true, 'no pointer match: maxTouchPoints decides');
  assert.equal(helpUsesTouch(media(false, false), 0), false);
  assert.equal(helpUsesTouch(() => { throw new Error('no media'); }, 1), true);
  assert.equal(helpUsesTouch(() => { throw new Error('no media'); }, 0), false);
  assert.equal(helpUsesTouch(null, 0), false);
  assert.equal(helpUsesTouch(undefined, 3), true);
});

test('detection does not read the user agent', () => {
  assert.equal(src.includes('userAgent'), false);
  assert.equal(app.includes('help-controls.js'), true);
  assert.match(src, /\(pointer: coarse\)/);
  assert.match(src, /maxTouchPoints/);
});

function panel() {
  const start = html.indexOf('id="panel-help"');
  const end = html.indexOf('id="collect-recovery"');
  assert.ok(start > 0 && end > start);
  return html.slice(start, end);
}

function visible(touch) {
  const drop = touch ? 'lk-help-keys' : 'lk-help-touch';
  return panel().replace(new RegExp(`<span class="${drop}">[\\s\\S]*?</span>`, 'g'), '');
}

test('every Help line that names a key has a touch line without that key', () => {
  const touch = visible(true);
  const keys = visible(false);
  assert.match(touch, /Use the joystick\./);
  assert.match(touch, /Hold Run\. Tap Jump\./);
  assert.match(touch, /Tap a landmark on the map, or walk up to stamp it\./);
  assert.match(touch, /tap Get in, or open Ride\./);
  assert.match(touch, /Move with the joystick \(hold Run, tap Jump\)/);
  assert.match(touch, /Tap Horn while driving\./);
  assert.doesNotMatch(touch, /WASD|Shift|arrow keys|press E|press H/);
  assert.match(keys, /WASD or the arrow keys\./);
  assert.match(keys, /Hold Shift to run\. Press Jump\./);
  assert.match(keys, /Walk up to a landmark to stamp it\./);
  assert.match(keys, /press E, or open Ride\./);
  assert.match(keys, /Move with WASD or the arrow keys \(Shift to run\)/);
  assert.match(keys, /press H/);
  assert.doesNotMatch(keys, /Use the joystick|Hold Run|Tap Horn|tap Get in|Tap a landmark/);
});

test('shared Help lines are unchanged on both, including the point values', () => {
  for (const touch of [true, false]) {
    const text = visible(touch);
    for (const line of [
      'How to play',
      'Collect points.',
      'Walk over items.',
      'Open World and',
      'pick a place.',
      'At a pitch, tap Start practice, then Kick ball.',
      'Walk to the water, open Ride, pick Boat.',
      'Collect as you explore.',
      'Flowers, fruit, coffee, little treasures from each city.',
      'See stage events',
      'Chat: the Chat button opens global and area text rooms.',
      'Flower - 5 points',
      'Mango - 10 points',
      'Jackfruit - 15 points',
      'Umbrella - 25 points',
      'Points count for your place and, if you picked one, your country.',
      'Photo mode: tap Photo, then the orange shutter for a clean picture.',
      'Camera drag speed in Settings: Slow, Normal or Fast.',
      'Add Vagro to your home screen for full-screen play.',
      'The screen stays awake while you play',
      'Fixes: a memory leak when travelling between cities',
      'CREDITS AND NOTICES',
      'DATA AND MAP SOURCES',
      'Open Database License',
    ]) assert.ok(text.includes(line), (touch ? 'touch' : 'desktop') + ' missing: ' + line);
  }
});

test('the new CSS sits before the first #41 marker and does not use lk-badge', () => {
  const i179 = css.indexOf('/* #179');
  const i41 = css.indexOf('/* #41');
  assert.ok(i179 > 0 && i41 > i179, 'new CSS is before the first #41 marker');
  const block = css.slice(i179, i41);
  assert.equal(block.includes('lk-badge'), false);
  assert.match(block, /prefers-reduced-motion/);
  assert.match(block, /pointer: coarse/);
  assert.match(block, /#07090b/);
  assert.match(block, /#ff7a1f|#ffa65c|255, 122, 31/);
  assert.equal(block.includes('#07272e'), false, 'intro block no longer paints the teal card');
  assert.equal(block.includes('#04181c'), false);
});
