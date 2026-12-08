// #71/#72: every city's Sports ground is a real practice pitch (lines, goals, nets), and a solo goal celebrates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const fb = readFileSync(new URL('../public/football.js', import.meta.url), 'utf8');
const ct = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
test('practiceFields offers the Sports ground in any city', () => {
  assert.match(fb, /p\.name==='Sports ground'/);
  assert.match(fb, /name:'Sports ground practice'/);
});
test('solo practice goals fire the celebration', () => {
  assert.match(fb, /tally\+\+;onGoal\?\.\(\{\.\.\.active\}\);onCelebrate\?\.\(\{\.\.\.active\},Math\.sign\(u\)\)/);
});
test('the Sports ground builds goal nets named goal-net with no RNG draw in the block', () => {
  const i = ct.indexOf('#71 pitch markings, goals and nets on the Sports ground'), j = ct.indexOf("places.push({ name: 'Sports ground'");
  assert.ok(i > 0 && j > i);
  const blk = ct.slice(i, j);
  assert.match(blk, /net\.name = 'goal-net'/);
  assert.doesNotMatch(blk, /\bR\(\)/);
});
test('football module still has no network or storage', () => {
  assert.doesNotMatch(fb, /fetch\(|localStorage|XMLHttpRequest|WebSocket/);
});
